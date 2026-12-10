/* eslint-env mocha */
// 26.4 sends a biome per block (vanilla's Strategy.createForBiomes: 16 per axis, linear palettes up to
// 4 bits, hashmap palettes up to 8); earlier versions one per 4x4x4 blocks with palettes up to 3 bits.
const assert = require('assert')
const { Vec3 } = require('vec3')
const { SmartBuffer } = require('smart-buffer')
const { pcVersions } = require('./versions')
const BiomeSection = require('../src/pc/common/PaletteBiome')

// A paletted container as vanilla's PalettedContainer.Data.write puts it on the wire (1.21.5+):
// bits, the palette (varint count, varint ids), then SimpleBitStorage's longs with no length:
// floor(64 / bits) entries per long, entry i in the low bits first, longs big-endian.
function vanillaContainer (bits, palette, indices) {
  const buf = new SmartBuffer()
  buf.writeUInt8(bits)
  const varint = v => { do { let b = v & 0x7f; v >>>= 7; if (v) b |= 0x80; buf.writeUInt8(b) } while (v) }
  varint(palette.length)
  palette.forEach(varint)
  const perLong = Math.floor(64 / bits)
  const longs = new Array(Math.ceil(indices.length / perLong)).fill(0n)
  indices.forEach((v, i) => {
    longs[Math.floor(i / perLong)] |= BigInt(v) << BigInt((i % perLong) * bits)
  })
  for (const l of longs) buf.writeBigUInt64BE(l)
  return buf.toBuffer()
}

const blockIndex = (x, y, z) => (y << 8) | (z << 4) | x

describe('per-block biome sections (26.4)', () => {
  for (const bits of [1, 2, 4, 5, 8]) {
    it(`reads a ${bits}-bit section as vanilla writes it`, () => {
      const palette = Array.from({ length: Math.min(2 ** bits, 40) }, (_, i) => i + 3)
      const indices = Array.from({ length: 4096 }, (_, i) => (i * 7 + (i >> 8)) % palette.length)
      const buf = SmartBuffer.fromBuffer(vanillaContainer(bits, palette, indices))
      const section = BiomeSection.read(buf, 7, true, true)
      assert.strictEqual(buf.remaining(), 0, 'reads exactly the container')
      for (const [x, y, z] of [[0, 0, 0], [3, 5, 7], [15, 15, 15], [9, 0, 14], [1, 12, 2]]) {
        assert.strictEqual(section.get({ x, y, z }), palette[indices[blockIndex(x, y, z)]], `biome at ${x} ${y} ${z}`)
      }
      const out = new SmartBuffer()
      section.write(out)
      assert.deepStrictEqual(out.toBuffer(), vanillaContainer(bits, palette, indices), 'writes it back the same')
    })
  }

  it('grows a palette past 3 bits without going to the global palette', () => {
    const section = new BiomeSection({ noSizePrefix: true, perBlock: true })
    for (let i = 0; i < 20; i++) section.set({ x: i % 16, y: i >> 4, z: 0 }, 100 + i)
    for (let i = 0; i < 20; i++) assert.strictEqual(section.get({ x: i % 16, y: i >> 4, z: 0 }), 100 + i)
    const out = new SmartBuffer()
    section.write(out)
    assert.strictEqual(out.toBuffer()[0], 5, 'a 21-entry palette is 5 bits, still local')
  })
})

for (const version of pcVersions.filter(v => !v.startsWith('bedrock') && require('minecraft-data')(v).version['>=']('1.18'))) {
  const registry = require('prismarine-registry')(version)
  const ChunkColumn = require('prismarine-chunk')(registry)
  const perBlock = registry.version['>=']('26.4')

  describe(`biome resolution on ${version}`, () => {
    it(perBlock ? 'keeps a biome per block' : 'keeps a biome per 4x4x4 blocks', () => {
      const column = new ChunkColumn()
      column.setBiomeId(new Vec3(5, 70, 9), 1)
      assert.strictEqual(column.getBiomeId(new Vec3(5, 70, 9)), 1)
      assert.strictEqual(column.getBiomeId(new Vec3(4, 71, 8)), perBlock ? 0 : 1, 'a neighbour in the same 4x4x4 cell')
      assert.strictEqual(column.getBiomeId(new Vec3(8, 70, 9)), 0, 'the next cell')
    })

    it('keeps the biomes through dump/load and toJson/fromJson', () => {
      const column = new ChunkColumn()
      const positions = [[0, -64, 0], [5, 70, 9], [15, 319, 15], [6, 70, 9], [5, 71, 9]].map(p => new Vec3(...p))
      positions.forEach((p, i) => column.setBiomeId(p, i + 1))
      const loaded = new ChunkColumn()
      loaded.load(column.dump())
      const fromJson = ChunkColumn.fromJson(column.toJson())
      for (const p of positions) {
        assert.strictEqual(loaded.getBiomeId(p), column.getBiomeId(p), `dump/load at ${p}`)
        assert.strictEqual(fromJson.getBiomeId(p), column.getBiomeId(p), `toJson/fromJson at ${p}`)
      }
    })
  })
}
