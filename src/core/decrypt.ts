import { PDFArray, PDFDict, PDFHexString, PDFName, PDFParser, type PDFObject, PDFRawStream, PDFRef, PDFString } from '@cantoo/pdf-lib'
import { AppError } from './errors'
import { dictAt, name } from './objects'

/**
 * Arregla cómo lee pdf-lib los PDF cifrados. Sin esto:
 * - un texto con un paréntesis suelto o una barra estropea el objeto que lo lleva,
 *   y se pierden índices, notas y campos;
 * - descifra también lo que nunca va cifrado, como el índice de objetos, y se
 *   pierden el título y el autor.
 *
 * pdf-lib no deja elegir quién lee el archivo, pero sí cambiar el creador que usa.
 */
export function useOwnDecryption(): void {
  const create = PDFParser.forBytesWithOptions
  PDFParser.forBytesWithOptions = (...args) => {
    const parser = args[5] ? new DecryptingParser(args) : create(...args)
    if (!args[5]) fixAfterParsing(parser)
    return parser
  }
}

type Args = Parameters<typeof PDFParser.forBytesWithOptions>
type Keys = NonNullable<Args[5]>
type Cipher = { decryptBlock(data: Uint8Array, finalize: boolean): Uint8Array }
/** Lo que pdf-lib no declara de su descifrado. */
type Transform = { StringCipherConstructor(): Cipher; StreamCipherConstructor(): Cipher }

class DecryptingParser extends PDFParser {
  private readonly keys: Keys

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
    return PDFHexString.of(Array.from(plain, (byte) => byte.toString(16).padStart(2, '0')).join(''))
  }

  protected override parseDictOrStream(ref?: PDFRef): ReturnType<PDFParser['parseDictOrStream']> {
    const object = super.parseDictOrStream(ref)
    if (!ref || !(object instanceof PDFRawStream) || !this.isEncrypted(object.dict)) return object
    return PDFRawStream.of(object.dict, this.ciphers(ref).StreamCipherConstructor().decryptBlock(object.contents, true))
  }

  private isEncrypted(dict: PDFDict): boolean {
    const type = dict.lookup(name('Type'))
    if (type === name('XRef')) return false
    // Los datos XMP pueden ir en claro, pero solo desde la cuarta versión del cifrado.
    const { algorithm, encryptMetadata } = this.keys as unknown as { algorithm: number; encryptMetadata: boolean }
    if (type === name('Metadata') && algorithm >= 4 && !encryptMetadata) return false
    // Un contenido puede decir que va sin cifrar.
    const filter = dict.lookup(name('Filter'))
    return (filter instanceof PDFArray ? filter.lookup(0) : filter) !== name('Crypt')
  }

  private ciphers(ref: PDFRef): Transform {
    return this.keys!.createCipherTransform(ref.objectNumber, ref.generationNumber) as unknown as Transform
  }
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
const oldLetters: Record<string, number> = {
  '•': 0x80, '…': 0x83, '—': 0x84, '–': 0x85, '‘': 0x8f, '’': 0x90, '“': 0x8d, '”': 0x8e, '™': 0x92, '€': 0xa0,
}

/** Las formas en que distintos programas han podido escribir la misma contraseña. */
export function passwordForms(password: string): string[] {
  const composed = password.normalize('NFC')
  const utf8 = String.fromCharCode(...new TextEncoder().encode(composed))
  const old = [...composed].map((letter) => String.fromCharCode(oldLetters[letter] ?? letter.codePointAt(0)!)).join('')
  return [...new Set([password, composed, old, utf8])]
}
