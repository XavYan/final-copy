import { PDFArray, PDFDict, PDFHexString, PDFName, PDFParser, type PDFObject, PDFRawStream, PDFRef, PDFString } from '@cantoo/pdf-lib'
import { AppError } from './errors'
import { dictAt, name, toHex } from './objects'

/**
 * Arregla cómo lee pdf-lib algunos PDF. Sin esto:
 * - si el tamaño de un contenido está apuntado en otro objeto, como hace LibreOffice,
 *   lo calcula a ojo y a veces le falta el último byte;
 * - en los cifrados, un texto con un paréntesis suelto o una barra estropea el objeto que lo lleva,
 *   y se pierden índices, notas y campos;
 * - en los cifrados, descifra también lo que nunca va cifrado, como el índice de objetos, y se
 *   pierden el título y el autor.
 *
 * pdf-lib no deja elegir quién lee el archivo, pero sí cambiar el creador que usa.
 */
export function useOwnReader(): void {
  PDFParser.forBytesWithOptions = (...args) => {
    const parser = args[5] ? new DecryptingReader(args) : new Reader(...args)
    if (!args[5]) fixAfterParsing(parser)
    return parser
  }
}

type Args = Parameters<typeof PDFParser.forBytesWithOptions>
type Keys = NonNullable<Args[5]>
type Cipher = { decryptBlock(data: Uint8Array, finalize: boolean): Uint8Array }
/** Lo que pdf-lib no declara de su descifrado. */
type Transform = { StringCipherConstructor(): Cipher; StreamCipherConstructor(): Cipher }

const endstream = Array.from('endstream', (char) => char.charCodeAt(0))

class Reader extends PDFParser {
  private lastDict?: PDFDict
  private lengths?: Map<string, number>

  constructor(...args: Args) {
    super(...args)
    this.data = args[0]
  }

  private readonly data: Uint8Array

  protected override parseDict(ref?: PDFRef): PDFDict {
    return (this.lastDict = super.parseDict(ref))
  }

  /** Dónde acaba un contenido que no dice su tamaño ahí mismo. Se llama justo después de leer su diccionario. */
  protected override findEndOfStreamFallback(...args: Parameters<PDFParser['findEndOfStreamFallback']>): number {
    const start = this.bytes.offset()
    const length = this.lastDict?.get(name('Length'))
    if (length instanceof PDFRef) {
      this.lengths ??= numbersIn(this.data)
      const end = start + (this.lengths.get(length.tag) ?? Infinity)
      if (end <= this.data.length) {
        this.bytes.moveTo(end)
        this.skipWhitespace()
        // Solo vale si el contenido acaba de verdad ahí.
        if (this.matchKeyword(endstream)) return end
        this.bytes.moveTo(start)
      }
    }
    return super.findEndOfStreamFallback(...args)
  }
}

/** Los objetos que son solo un número, por su referencia. Va por trozos para no duplicar en memoria un archivo grande. */
function numbersIn(data: Uint8Array): Map<string, number> {
  const found = new Map<string, number>()
  const decoder = new TextDecoder('latin1')
  const size = 1 << 20
  for (let at = 0; at < data.length; at += size) {
    const text = decoder.decode(data.subarray(at, at + size + 100))
    for (const [, object, generation, value] of text.matchAll(/(?<!\d)(\d{1,10})\s{1,5}(\d{1,5})\s{1,5}obj\s{1,5}(\d{1,10})\s{1,5}endobj/g)) {
      found.set(PDFRef.of(Number(object), Number(generation)).tag, Number(value))
    }
  }
  return found
}

class DecryptingReader extends Reader {
  private readonly keys: Keys
  /** Cada texto descifrado, con el que había en el archivo. */
  private readonly originals = new WeakMap<PDFObject, PDFObject>()

  constructor([bytes, speed, strict, warn, capNumbers, keys, incremental]: Args) {
    // Con esta clave de paso, pdf-lib lee todo tal cual. Lo descifrado se decide aquí.
    const { encryptionKey } = keys as unknown as { encryptionKey: Uint8Array }
    const untouched = { encryptionKey, createCipherTransform: () => ({ decryptBytes: (data: Uint8Array) => data }) }
    super(bytes, speed, strict, warn, capNumbers, untouched as unknown as Keys, incremental)
    this.keys = keys!
  }

  protected override parseString(ref?: PDFRef): PDFString {
    // En hexadecimal no hay nada que escapar. Para pdf-lib los dos tipos de texto son intercambiables.
    return this.decryptText(super.parseString(), ref) as unknown as PDFString
  }

  protected override parseHexString(ref?: PDFRef): PDFHexString {
    return this.decryptText(super.parseHexString(), ref) as PDFHexString
  }

  private decryptText(text: PDFString | PDFHexString, ref?: PDFRef): PDFString | PDFHexString {
    if (!ref) return text
    const plain = this.ciphers(ref).StringCipherConstructor().decryptBlock(text.asBytes(), true)
    const result = toHex(plain)
    this.originals.set(result, text)
    return result
  }

  protected override parseDict(ref?: PDFRef): PDFDict {
    const dict = super.parseDict(ref)
    // Una firma digital no va cifrada, aunque sí el resto de sus datos.
    const signature = dict.has(name('ByteRange')) && this.originals.get(dict.get(name('Contents'))!)
    if (signature) dict.set(name('Contents'), signature)
    return dict
  }

  protected override parseDictOrStream(ref?: PDFRef): ReturnType<PDFParser['parseDictOrStream']> {
    const object = super.parseDictOrStream(ref)
    if (!ref || !(object instanceof PDFRawStream) || !this.isEncrypted(object.dict)) return object
    const own = takeOwnMethod(object.dict)
    if (own === name('Identity')) return object
    const cipher = own ? this.cipherNamed(own, ref) : this.ciphers(ref).StreamCipherConstructor()
    return PDFRawStream.of(object.dict, cipher.decryptBlock(object.contents, true))
  }

  private isEncrypted(dict: PDFDict): boolean {
    const type = dict.lookup(name('Type'))
    if (type === name('XRef')) return false
    // Los datos XMP pueden ir en claro, pero solo desde la cuarta versión del cifrado.
    const { algorithm, encryptMetadata } = this.keys as unknown as { algorithm: number; encryptMetadata: boolean }
    return !(type === name('Metadata') && algorithm >= 4 && !encryptMetadata)
  }

  private cipherNamed(method: PDFName, { objectNumber, generationNumber }: PDFRef): Cipher {
    const keys = this.keys as unknown as {
      cf: PDFDict
      encryptionKey: Uint8Array
      buildCipherConstructor(...args: [PDFDict, PDFName, number, number, Uint8Array]): () => Cipher
    }
    return keys.buildCipherConstructor(keys.cf, method, objectNumber, generationNumber, keys.encryptionKey)()
  }

  private ciphers(ref: PDFRef): Transform {
    return this.keys!.createCipherTransform(ref.objectNumber, ref.generationNumber) as unknown as Transform
  }
}

/** Un contenido puede elegir su propio cifrado, o ninguno. Lo devuelve y lo quita, porque el resultado ya va descifrado. */
function takeOwnMethod(dict: PDFDict): PDFName | undefined {
  const [filters, params] = ['Filter', 'DecodeParms'].map((key) => {
    const value = dict.lookup(name(key))
    return value instanceof PDFArray ? value.asArray().map((_, i) => value.lookup(i)) : value ? [value] : []
  }) as [PDFObject[], (PDFObject | undefined)[]]
  if (filters[0] !== name('Crypt')) return undefined
  const [own] = params
  for (const [key, list] of [['Filter', filters], ['DecodeParms', params]] as const) {
    const rest = list.slice(1)
    if (rest.some(Boolean)) dict.set(name(key), dict.context.obj(rest.map((value) => value ?? null) as PDFObject[]))
    else dict.delete(name(key))
  }
  const method = own instanceof PDFDict ? own.lookup(name('Name')) : undefined
  return method instanceof PDFName ? method : name('Identity')
}

/** Antes de descifrar, pdf-lib lee el archivo sin clave. Ahí se completan los datos del cifrado que otros programas dejan mal. */
function fixAfterParsing(parser: PDFParser): void {
  const parse = parser.parseDocument
  parser.parseDocument = async () => {
    const context = await parse.call(parser)
    const { trailerInfo } = context
    const encryption = context.lookup(trailerInfo.Encrypt)
    if (!(encryption instanceof PDFDict)) return context
    if (!(context.lookup(trailerInfo.ID) instanceof PDFArray)) {
      const empty = PDFHexString.of('')
      trailerInfo.ID = context.obj([empty, empty]) as PDFObject
    }
    // La norma pide bits, pero hay quien escribe bytes.
    const length = Number(encryption.lookup(name('Length'))?.toString())
    if (length > 0 && length < 40) encryption.set(name('Length'), context.obj(length * 8))
    const methods = dictAt(encryption, 'CF')
    for (const key of ['StmF', 'StrF']) {
      const chosen = encryption.lookup(name(key))
      const method = chosen instanceof PDFName ? dictAt(methods, chosen.decodeText())?.lookup(name('CFM')) : undefined
      if (method && !['None', 'V2', 'AESV2', 'AESV3'].some((known) => method === name(known))) throw new AppError('cifrado')
    }
    return context
  }
}

/** Letras que los cifrados antiguos guardan con un número distinto del que usan las webs. */
const oldLetters = '•†‡…—–ƒ⁄‹›−‰„“”‘’‚™ﬁﬂŁŒŠŸŽıłœšž\0€'

/** Las formas en que distintos programas han podido escribir la misma contraseña. */
export function passwordForms(password: string): string[] {
  const composed = password.normalize('NFC')
  const utf8 = String.fromCharCode(...new TextEncoder().encode(composed))
  const old = [...composed].map((letter) => String.fromCharCode(oldLetters.includes(letter) ? 0x80 + oldLetters.indexOf(letter) : letter.codePointAt(0)!)).join('')
  return [...new Set([password, composed, old, utf8])]
}
