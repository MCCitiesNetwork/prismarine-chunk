/* eslint-env mocha */

const assert = require('assert')
const { SmartBuffer } = require('smart-buffer')
const BitArraySpan = require('../src/pc/common/BitArray')
const BitArrayNoSpan = require('../src/pc/common/BitArrayNoSpan')
const bitarrays = {
  BitArraySpan,
  BitArrayNoSpan
}
Object.entries(bitarrays).forEach(([name, BitArray]) => {
  describe(name, () => {
    /*
    it('throws when instantiating BitArray with bad bitsPerValue', () => {
      assert.throws(() => {
      // eslint-disable-next-line
      new BitArray({
          bitsPerValue: -1,
          capacity: 1
        })
      })
      assert.throws(() => {
      // eslint-disable-next-line
      new BitArray({
          bitsPerValue: 0,
          capacity: 1
        })
      })
      assert.throws(() => {
      // eslint-disable-next-line
      new BitArray({
          bitsPerValue: 65,
          capacity: 1
        })
      })
      assert.doesNotThrow(() => {
      // eslint-disable-next-line
      new BitArray({
          bitsPerValue: 1,
          capacity: 1
        })
        // eslint-disable-next-line
      new BitArray({
          bitsPerValue: 32,
          capacity: 1
        })
      })
    }) */

    it('writes and reads values correctly', () => {
      const bitArr = new BitArray({
        bitsPerValue: 5,
        capacity: 4096
      })
      for (let i = 0; i < 4096; ++i) {
        bitArr.set(i, 8)
        assert.strictEqual(bitArr.get(i), 8)
      }
    })

    it('does not overflow', () => {
      const bitArr = new BitArray({
        bitsPerValue: 4,
        capacity: 4096
      })
      for (let i = 0; i < 8; ++i) {
        bitArr.set(i, 15)
        assert.strictEqual(bitArr.get(i), 15)
      }
      assert(bitArr.data[0] > 0, `${bitArr.data[0]} is negative`)
    })

    /* it('throws when writing out of bounds', () => {
      const bitArr = new BitArray({
        bitsPerValue: 4,
        capacity: 10
      })
      assert.throws(() => {
        bitArr.set(-1, 2)
      })
      assert.throws(() => {
        bitArr.set(10, 2)
      })
      assert.doesNotThrow(() => {
        bitArr.set(0, 2)
      })
      assert.doesNotThrow(() => {
        bitArr.set(9, 2)
      })
    })

    it('throws when reading out of bounds', () => {
      const bitArr = new BitArray({
        bitsPerValue: 4,
        capacity: 10
      })
      assert.throws(() => {
        bitArr.get(-1, 2)
      })
      assert.throws(() => {
        bitArr.get(10, 2)
      })
      assert.doesNotThrow(() => {
        bitArr.get(0, 2)
      })
      assert.doesNotThrow(() => {
        bitArr.get(9, 2)
      })
    })

    it('throws when setting a larger value than allowed', () => {
      const bitArr = new BitArray({
        bitsPerValue: 3,
        capacity: 10
      })
      assert.throws(() => {
        bitArr.set(0, 8)
      })
      assert.doesNotThrow(() => {
        bitArr.set(0, 7)
      })
    }) */

    it('succeeds with resizing', () => {
      const bitArr = new BitArray({
        bitsPerValue: 4,
        capacity: 10
      })
      bitArr.set(0, 7)
      assert.doesNotThrow(() => {
        bitArr.resizeTo(3)
      })
    })
    /*
    it('fails when resizing', () => {
      const bitArr = new BitArray({
        bitsPerValue: 4,
        capacity: 10
      })
      bitArr.set(0, 8)
      assert.throws(() => {
        bitArr.resizeTo(3)
      })
    }) */
    it('convert from array cycle', () => {
      const array = []
      for (let i = 0; i < 4096; i++) array.push(i % 32)
      const bitArr = BitArray.fromArray(array, 5)
      const array2 = bitArr.toArray()
      assert.strictEqual(array.length, array2.length)
      assert.strictEqual(array.length, bitArr.capacity)
      for (let i = 0; i < 4096; i++) {
        assert.strictEqual(bitArr.get(i), array[i])
        assert.strictEqual(array[i], array2[i])
      }
    })

    it('reads a Minecraft light nibble buffer without reordering', () => {
      const buf = Buffer.alloc(2048)
      const expected = new Array(4096)
      for (let i = 0; i < 4096; i++) {
        const v = (i * 3 + 5) & 15
        expected[i] = v
        if (i & 1) buf[i >> 1] |= v << 4
        else buf[i >> 1] |= v
      }
      const bitArr = new BitArray({ bitsPerValue: 4, capacity: 4096 }).readLightBuffer(SmartBuffer.fromBuffer(buf))
      for (let i = 0; i < 4096; i++) assert.strictEqual(bitArr.get(i), expected[i])
    })

    it('writes a Minecraft light nibble buffer that round-trips bytes exactly', () => {
      const bitArr = new BitArray({ bitsPerValue: 4, capacity: 4096 })
      for (let i = 0; i < 4096; i++) bitArr.set(i, (i * 7 + 1) & 15)
      const out = new SmartBuffer()
      bitArr.writeLightBuffer(out)
      const buf = out.toBuffer()
      assert.strictEqual(buf.length, 2048)
      const reread = new BitArray({ bitsPerValue: 4, capacity: 4096 }).readLightBuffer(SmartBuffer.fromBuffer(buf))
      for (let i = 0; i < 4096; i++) {
        assert.strictEqual(reread.get(i), (i * 7 + 1) & 15)
        const nibble = (i & 1) ? (buf[i >> 1] >> 4) : (buf[i >> 1] & 15)
        assert.strictEqual(nibble, (i * 7 + 1) & 15)
      }
    })

    it('no side-effects Or', () => {
      const a = BitArrayNoSpan.fromLongArray([[0, 1]], 1)
      const b = BitArrayNoSpan.fromLongArray([[0, 2]], 1)
      const c = BitArrayNoSpan.or(a, b)
      assert.strictEqual(a.data[0], 1)
      assert.strictEqual(b.data[0], 2)
      assert.strictEqual(c.data[0], 3)
    })
  })
})

// 26.3+ light masks are java.util.BitSet.toByteArray(): bit i lives in bit (i % 8)
// of byte (i / 8), and trailing zero bytes are not sent.
describe('BitArrayNoSpan byte arrays (java.util.BitSet layout)', () => {
  const BitArray = BitArrayNoSpan

  it('reads bit i from bit (i % 8) of byte (i / 8)', () => {
    const bitArray = BitArray.fromByteArray([0x01, 0x02, 0x00, 0x82, 0x00, 0x00, 0x00, 0x00, 0x01], 1)
    const set = []
    for (let i = 0; i < bitArray.capacity; i++) if (bitArray.get(i)) set.push(i)
    assert.deepStrictEqual(set, [0, 9, 25, 31, 64])
  })

  it('writes the bytes java.util.BitSet.toByteArray() writes', () => {
    const bitArray = new BitArray({ bitsPerValue: 1, capacity: 128 })
    for (const i of [0, 9, 25, 31, 64]) bitArray.set(i, 1)
    assert.deepStrictEqual(bitArray.toByteArray(), [0x01, 0x02, 0x00, 0x82, 0x00, 0x00, 0x00, 0x00, 0x01])
  })

  it('writes an empty array for an empty set', () => {
    assert.deepStrictEqual(new BitArray({ bitsPerValue: 1, capacity: 26 }).toByteArray(), [])
  })

  it('reads an empty array as an empty set', () => {
    const bitArray = BitArray.fromByteArray([], 1)
    assert.strictEqual(bitArray.get(0), 0)
  })

  it('round-trips through a byte array', () => {
    const bitArray = new BitArray({ bitsPerValue: 1, capacity: 26 })
    for (const i of [1, 2, 7, 8, 15, 16, 24, 25]) bitArray.set(i, 1)
    const copy = BitArray.fromByteArray(bitArray.toByteArray(), 1)
    for (let i = 0; i < 26; i++) assert.strictEqual(copy.get(i), bitArray.get(i), `bit ${i}`)
  })
})
