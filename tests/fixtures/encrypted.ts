/**
 * pdf-lib solo escribe textos cifrados dentro de objetos comprimidos. Estas muestras
 * los llevan sueltos y entre paréntesis, como hacen muchos programas.
 */
import { createCipheriv, createHash, randomBytes } from 'node:crypto'

const literal = (data: Uint8Array) => `(${Buffer.from(data).toString('latin1').replace(/[\\()]/g, '\\$&').replace(/\r/g, '\\r')})`
const padding = Buffer.from('28bf4e5e4e758a4164004e56fffa01082e2e00b6d0683e802f0ca9fe6453697a', 'hex')
const md5 = (...parts: Uint8Array[]) => createHash('md5').update(Buffer.concat(parts)).digest()
const sha = (...parts: Uint8Array[]) => createHash('sha256').update(Buffer.concat(parts)).digest()

function rc4(key: Uint8Array, data: Uint8Array): Buffer {
  const s = Array.from({ length: 256 }, (_, i) => i)
  for (let i = 0, j = 0; i < 256; i++) {
    j = (j + s[i]! + key[i % key.length]!) & 255
    ;[s[i], s[j]] = [s[j]!, s[i]!]
  }
  let i = 0
  let j = 0
  return Buffer.from(data).map((byte) => {
    i = (i + 1) & 255
    j = (j + s[i]!) & 255
    ;[s[i], s[j]] = [s[j]!, s[i]!]
    return byte ^ s[(s[i]! + s[j]!) & 255]!
  }) as Buffer
}

function aes(key: Uint8Array, data: Uint8Array): Buffer {
  const iv = randomBytes(16)
  const cipher = createCipheriv(`aes-${key.length * 8}-cbc`, key, iv)
  return Buffer.concat([iv, cipher.update(data), cipher.final()])
}

export interface EncryptedSample {
  method: 'RC4-128' | 'AES-128' | 'AES-256-R5'
  title: string
  /** El título del apartado del índice y el texto de una nota. */
  texts: [string, string]
  /** Contraseña de apertura, ya en los bytes que escribiría el otro programa. */
  password: Uint8Array
  /** Los datos XMP van sin cifrar. */
  clearMetadata?: boolean
  /** El índice de objetos es de los modernos. */
  xrefStream?: boolean
  /** Fallos que cometen algunos programas. */
  noId?: boolean
  lengthInBytes?: boolean
  cfm?: string
  /** El contenido de la página elige este cifrado para él solo. */
  ownMethod?: 'Identity' | 'StdCF'
}

export function encryptedSample(o: EncryptedSample): Uint8Array {
  const id = o.noId ? Buffer.alloc(0) : Buffer.from('0123456789abcdef')
  let key: Buffer
  let entries: string
  if (o.method === 'AES-256-R5') {
    key = randomBytes(32)
    const [validation, salt] = [randomBytes(8), randomBytes(8)]
    const U = Buffer.concat([sha(o.password, validation), validation, salt])
    const wrap = createCipheriv('aes-256-cbc', sha(o.password, salt), Buffer.alloc(16)).setAutoPadding(false)
    const UE = wrap.update(key)
    entries = `/V 5 /R 5 /Length 256 /O ${literal(randomBytes(48))} /OE ${literal(randomBytes(32))} /U ${literal(U)} /UE ${literal(UE)} /Perms ${literal(randomBytes(16))}`
  } else {
    const O = randomBytes(32)
    const P = Buffer.from([0xfc, 0xff, 0xff, 0xff])
    key = md5(Buffer.concat([o.password, padding]).subarray(0, 32), O, P, id, o.clearMetadata ? Buffer.alloc(4, 255) : Buffer.alloc(0))
    for (let i = 0; i < 50; i++) key = md5(key)
    let U = rc4(key, md5(padding, id))
    for (let i = 1; i < 20; i++) U = rc4(key.map((byte) => byte ^ i), U)
    const [v, r] = o.method === 'AES-128' ? [4, 4] : [2, 3]
    entries = `/V ${v} /R ${r} /Length ${o.lengthInBytes ? 16 : 128} /O ${literal(O)} /U ${literal(Buffer.concat([U, Buffer.alloc(16)]))}`
  }
  const cfm = o.cfm ?? { 'RC4-128': '', 'AES-128': 'AESV2', 'AES-256-R5': 'AESV3' }[o.method]
  const filters = cfm && `/CF << /StdCF << /CFM /${cfm} /AuthEvent /DocOpen /Length ${key.length} >> >> /StmF /StdCF /StrF /StdCF`
  const encrypt = `<< /Filter /Standard ${entries} /P -4 ${filters} ${o.clearMetadata ? '/EncryptMetadata false' : ''} >>`

  const cipher = (n: number, data: Uint8Array) => {
    if (o.method === 'AES-256-R5') return aes(key, data)
    const own = md5(key, Buffer.from([n & 255, n >> 8, 0, 0, 0]), Buffer.from(o.method === 'AES-128' ? 'sAlT' : ''))
    return o.method === 'AES-128' ? aes(own, data) : rc4(own, data)
  }
  const text = (n: number, value: string) => literal(cipher(n, Buffer.from(value, 'latin1')))
  const stream = (dict: string, data: Uint8Array) =>
    `<< ${dict} /Length ${data.length} >>\nstream\n${Buffer.from(data).toString('latin1')}\nendstream`
  const page = Buffer.from('BT /F1 24 Tf 30 340 Td (Hola) Tj ET')
  const xmp = Buffer.from('<x:xmpmeta>datos</x:xmpmeta>')

  const objects = [
    '<< /Type /Catalog /Pages 2 0 R /Outlines 6 0 R /Metadata 9 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 400] /Resources << /Font << /F1 5 0 R >> >> /Contents 4 0 R /Annots [8 0 R] >>',
    stream(o.ownMethod ? `/Filter [/Crypt] /DecodeParms [<< /Name /${o.ownMethod} >>]` : '', o.ownMethod === 'Identity' ? page : cipher(4, page)),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Outlines /First 7 0 R /Last 7 0 R /Count 1 >>',
    `<< /Title ${text(7, o.texts[0])} /Parent 6 0 R /Dest [3 0 R /Fit] >>`,
    `<< /Type /Annot /Subtype /Text /Rect [10 10 30 30] /Contents ${text(8, o.texts[1])} >>`,
    stream('/Type /Metadata /Subtype /XML', o.clearMetadata ? xmp : cipher(9, xmp)),
    `<< /Title ${text(10, o.title)} >>`,
    encrypt,
  ]
  let pdf = '%PDF-1.7\n'
  const offsets = objects.map((body, i) => {
    const at = pdf.length
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`
    return at
  })
  const trailer = `/Root 1 0 R /Info 10 0 R /Encrypt 11 0 R ${o.noId ? '' : `/ID [${literal(id)} ${literal(id)}]`}`
  const start = pdf.length
  if (o.xrefStream) {
    const rows = Buffer.alloc(13 * 5)
    ;[...offsets, start].forEach((at, i) => {
      rows[(i + 1) * 5] = 1
      rows.writeUInt32BE(at, (i + 1) * 5 + 1)
    })
    pdf += `12 0 obj\n${stream(`/Type /XRef /Size 13 /W [1 4 0] ${trailer}`, rows)}\nendobj\n`
  } else {
    pdf += `xref\n0 12\n0000000000 65535 f \n${offsets.map((at) => `${String(at).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size 12 ${trailer} >>\n`
  }
  return new Uint8Array(Buffer.from(`${pdf}startxref\n${start}\n%%EOF\n`, 'latin1'))
}
