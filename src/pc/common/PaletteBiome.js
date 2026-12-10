const constants = require('./constants')
const paletteContainer = require('./PaletteContainer')
const varInt = require('../common/varInt')
const SingleValueContainer = paletteContainer.SingleValueContainer
const IndirectPaletteContainer = paletteContainer.IndirectPaletteContainer
const DirectPaletteContainer = paletteContainer.DirectPaletteContainer

// Up to 26.3 a section's biomes are a 4x4x4 grid (one per 4x4x4 blocks) with palettes of up to
// 3 bits. 26.4 keeps one per block (vanilla's Strategy.createForBiomes: 16 per axis, linear
// palettes up to 4 bits and hashmap palettes up to 8, the same on the wire), indexed like blocks.
const NOISE_LAYOUT = { axisBits: 2, volume: constants.BIOME_SECTION_VOLUME, maxBits: constants.MAX_BITS_PER_BIOME }
const PER_BLOCK_LAYOUT = { axisBits: 4, volume: constants.BLOCK_SECTION_VOLUME, maxBits: constants.MAX_BITS_PER_BIOME_PER_BLOCK }
const layoutOf = perBlock => perBlock ? PER_BLOCK_LAYOUT : NOISE_LAYOUT

class BiomeSection {
  constructor (options) {
    this.noSizePrefix = options?.noSizePrefix // 1.21.5+ writes no size prefix before chunk containers, it's computed dynamically to save 1 byte
    this.perBlock = options?.perBlock ?? false
    this.layout = layoutOf(this.perBlock)
    this.data = options?.data ?? new SingleValueContainer({
      noSizePrefix: this.noSizePrefix,
      value: options?.singleValue ?? 0,
      bitsPerValue: constants.MIN_BITS_PER_BIOME,
      capacity: this.layout.volume,
      maxBits: this.layout.maxBits
    })
  }

  getIndex (pos) {
    const b = this.layout.axisBits
    return (((pos.y << b) | pos.z) << b) | pos.x
  }

  toJson () {
    return this.data.toJson()
  }

  static fromJson (j, options) {
    return new BiomeSection({
      ...options,
      data: paletteContainer.fromJson(j)
    })
  }

  get (pos) {
    return this.data.get(this.getIndex(pos))
  }

  set (pos, biomeId) {
    this.data = this.data.set(this.getIndex(pos), biomeId)
  }

  static fromLocalPalette ({ palette, data, noSizePrefix, perBlock }) {
    const layout = layoutOf(perBlock)
    return new BiomeSection({
      noSizePrefix,
      perBlock,
      data: palette.length === 1
        ? new SingleValueContainer({
          noSizePrefix,
          value: palette[0],
          bitsPerValue: constants.MIN_BITS_PER_BIOME,
          capacity: layout.volume,
          maxBits: layout.maxBits
        })
        : new IndirectPaletteContainer({
          noSizePrefix,
          palette,
          maxBits: layout.maxBits,
          data
        })
    })
  }

  write (smartBuffer) {
    this.data.write(smartBuffer)
  }

  static read (smartBuffer, maxBitsPerBiome = constants.GLOBAL_BITS_PER_BIOME, noSizePrefix, perBlock = false) {
    const layout = layoutOf(perBlock)
    const bitsPerBiome = smartBuffer.readUInt8()
    if (bitsPerBiome > 8) throw new Error(`Bits per biome is too big: ${bitsPerBiome}`)

    // Case 1: Single Value Container (all biomes in the section are the same)
    if (bitsPerBiome === 0) {
      const section = new BiomeSection({
        noSizePrefix,
        perBlock,
        singleValue: varInt.read(smartBuffer)
      })
      if (!noSizePrefix) smartBuffer.readUInt8()
      return section
    }

    // Case 2: Direct Palette (global palette)
    if (bitsPerBiome > layout.maxBits) {
      return new BiomeSection({
        noSizePrefix,
        perBlock,
        data: new DirectPaletteContainer({
          noSizePrefix,
          bitsPerValue: maxBitsPerBiome,
          capacity: layout.volume
        }).readBuffer(smartBuffer, bitsPerBiome)
      })
    }

    // Case 3: Indirect Palette (local palette)
    const palette = []
    const paletteLength = varInt.read(smartBuffer)
    for (let i = 0; i < paletteLength; ++i) {
      palette.push(varInt.read(smartBuffer))
    }

    return new BiomeSection({
      noSizePrefix,
      perBlock,
      data: new IndirectPaletteContainer({
        noSizePrefix,
        bitsPerValue: bitsPerBiome,
        capacity: layout.volume,
        maxBits: layout.maxBits,
        palette
      }).readBuffer(smartBuffer, bitsPerBiome)
    })
  }
}

module.exports = BiomeSection
