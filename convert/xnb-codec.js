/* XNB decompression (LZX and LZ4) taken from xnb.js 1.3.0 by Lybell, https://github.com/lybell-art/xnb-js,
 * itself based on XnbCli by LeonBlade. Licensed LGPL-3.0; the LZX decoder is LGPL-2.1 / Ms-PL (header kept below);
 * the LZ4 block decoder is from lz4js (ISC). Only these parts are included, unchanged. */
(function(){
class XnbError extends Error {
	constructor() {
		let message = arguments.length > 0 && arguments[0] !== undefined ? arguments[0] : '';
		super(message);
		this.name = "XnbError";
		this.message = message;
		Error.captureStackTrace(this, XnbError);
	}
}
const LITTLE_ENDIAN = true;
class BufferReader {
	constructor(buffer) {
		let endianus = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : LITTLE_ENDIAN;
		this._endianus = endianus;
		this._buffer = buffer.slice();
		this._dataView = new DataView(this._buffer);
		this._offset = 0;
		this._bitOffset = 0;
	}
	seek(index) {
		let origin = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : this._offset;
		const offset = this._offset;
		this._offset = Math.max(origin + Number.parseInt(index), 0);
		if (this._offset < 0 || this._offset > this.buffer.length) throw new RangeError("Buffer seek out of bounds! ".concat(this._offset, " ").concat(this.buffer.length));
		return this._offset - offset;
	}
	get bytePosition() {
		return Number.parseInt(this._offset);
	}
	set bytePosition(value) {
		this._offset = value;
	}
	get bitPosition() {
		return Number.parseInt(this._bitOffset);
	}
	set bitPosition(offset) {
		if (offset < 0) offset = 16 - offset;
		this._bitOffset = offset % 16;
		const byteSeek = (offset - Math.abs(offset) % 16) / 16 * 2;
		this.seek(byteSeek);
	}
	get size() {
		return this.buffer.byteLength;
	}
	get buffer() {
		return this._buffer;
	}
	copyFrom(buffer) {
		let targetIndex = arguments.length > 1 && arguments[1] !== undefined ? arguments[1] : 0;
		let sourceIndex = arguments.length > 2 && arguments[2] !== undefined ? arguments[2] : 0;
		let length = arguments.length > 3 && arguments[3] !== undefined ? arguments[3] : buffer.byteLength;
		const sourceView = new Uint8Array(buffer);
		const isOverflow = this.buffer.byteLength < length + targetIndex;
		let targetBuffer = this.buffer;
		let targetView = this._dataView;
		if (isOverflow) {
			targetBuffer = new ArrayBuffer(this.buffer.byteLength + (length + targetIndex - this.buffer.byteLength));
			targetView = new DataView(targetBuffer);
			for (let i = 0; i < this.buffer.byteLength; i++) {
				targetView.setUint8(i, this._dataView.getUint8(i));
			}
		}
		for (let i = sourceIndex, j = targetIndex; i < length; i++, j++) {
			targetView.setUint8(j, sourceView[i]);
		}
		if (isOverflow) {
			this._buffer = targetBuffer;
			this._dataView = targetView;
		}
	}
	read(count) {
		const buffer = this.buffer.slice(this._offset, this._offset + count);
		this.seek(count);
		return buffer;
	}
	readByte() {
		return this.readUInt();
	}
	readInt() {
		const value = this._dataView.getInt8(this._offset);
		this.seek(1);
		return value;
	}
	readUInt() {
		const value = this._dataView.getUint8(this._offset);
		this.seek(1);
		return value;
	}
	readUInt16() {
		const value = this._dataView.getUint16(this._offset, this._endianus);
		this.seek(2);
		return value;
	}
	readUInt32() {
		const value = this._dataView.getUint32(this._offset, this._endianus);
		this.seek(4);
		return value;
	}
	readInt16() {
		const value = this._dataView.getInt16(this._offset, this._endianus);
		this.seek(2);
		return value;
	}
	readInt32() {
		const value = this._dataView.getInt32(this._offset, this._endianus);
		this.seek(4);
		return value;
	}
	readSingle() {
		const value = this._dataView.getFloat32(this._offset, this._endianus);
		this.seek(4);
		return value;
	}
	readDouble() {
		const value = this._dataView.getFloat64(this._offset, this._endianus);
		this.seek(8);
		return value;
	}
	readString() {
		let count = arguments.length > 0 && arguments[0] !== undefined ? arguments[0] : -1;
		const chars = [];
		this._offset;
		if (count === -1) {
			while (this.peekByte(1) != 0x0) chars.push(this.readByte());
		} else {
			for (let i = 0; i < count; i++) {
				chars.push(this.readByte());
			}
		}
		return UTF8ToString(chars);
	}
	peek(count) {
		const buffer = this.read(count);
		this.seek(-count);
		return buffer;
	}
	peekByte() {
		return this.peekUInt();
	}
	peekInt() {
		const value = this._dataView.getInt8(this._offset);
		return value;
	}
	peekUInt() {
		const value = this._dataView.getUint8(this._offset);
		return value;
	}
	peekUInt16() {
		const value = this._dataView.getUint16(this._offset, this._endianus);
		return value;
	}
	peekUInt32() {
		const value = this._dataView.getUint32(this._offset, this._endianus);
		return value;
	}
	peekInt16() {
		const value = this._dataView.getInt16(this._offset, this._endianus);
		return value;
	}
	peekInt32() {
		const value = this._dataView.getInt32(this._offset, this._endianus);
		return value;
	}
	peekSingle() {
		const value = this._dataView.getFloat32(this._offset, this._endianus);
		return value;
	}
	peekDouble() {
		const value = this._dataView.getFloat64(this._offset, this._endianus);
		return value;
	}
	peekString() {
		let count = arguments.length > 0 && arguments[0] !== undefined ? arguments[0] : 0;
		const chars = [];
		const startOffset = this._offset;
		if (count === 0) {
			while (this.peekByte(1) != 0x0) chars.push(this.readByte());
		} else {
			for (let i = 0; i < count; i++) {
				chars.push(this.readByte());
			}
		}
		this.bytePosition = startOffset;
		return UTF8ToString(chars);
	}
	read7BitNumber() {
		let result = 0;
		let bitsRead = 0;
		let value;
		do {
			value = this.readByte();
			result |= (value & 0x7F) << bitsRead;
			bitsRead += 7;
		} while (value & 0x80);
		return result;
	}
	readLZXBits(bits) {
		let bitsLeft = bits;
		let read = 0;
		while (bitsLeft > 0) {
			const peek = this._dataView.getUint16(this._offset, true);
			const bitsInFrame = Math.min(Math.max(bitsLeft, 0), 16 - this.bitPosition);
			const offset = 16 - this.bitPosition - bitsInFrame;
			const value = (peek & 2 ** bitsInFrame - 1 << offset) >> offset;
			bitsLeft -= bitsInFrame;
			this.bitPosition += bitsInFrame;
			read |= value << bitsLeft;
		}
		return read;
	}
	peekLZXBits(bits) {
		let bitPosition = this.bitPosition;
		let bytePosition = this.bytePosition;
		const read = this.readLZXBits(bits);
		this.bitPosition = bitPosition;
		this.bytePosition = bytePosition;
		return read;
	}
	readLZXInt16() {
		let seek = arguments.length > 0 && arguments[0] !== undefined ? arguments[0] : true;
		const lsB = this.readByte();
		const msB = this.readByte();
		if (!seek) this.seek(-2);
		return lsB << 8 | msB;
	}
	align() {
		if (this.bitPosition > 0) this.bitPosition += 16 - this.bitPosition;
	}
}

class BufferWriter {
	constructor() {
		let size = arguments.length > 0 && arguments[0] !== undefined ? arguments[0] : 2048;
		this._buffer = new ArrayBuffer(size);
		this._dataView = new DataView(this._buffer);
		this.bytePosition = 0;
	}
	get buffer() {
		return this._buffer;
	}
	reconnectDataView() {
		this._dataView = new DataView(this._buffer);
	}
	trim() {
		let pending = arguments.length > 0 && arguments[0] !== undefined ? arguments[0] : false;
		this._buffer = this.buffer.slice(0, this.bytePosition);
		if (!pending) this.reconnectDataView();
	}
	alloc(bytes) {
		if (this._buffer.byteLength <= this.bytePosition + bytes) {
			const tBuffer = new ArrayBuffer(this._buffer.byteLength + bytes);
			const tDataView = new DataView(tBuffer);
			for (let i = 0; i < this.buffer.byteLength; i++) {
				tDataView.setUint8(i, this._dataView.getUint8(i));
			}
			this._buffer = tBuffer;
			this._dataView = tDataView;
		}
		return this;
	}
	concat(buffer) {
		const targetBufferView = new Uint8Array(buffer);
		const newPosition = this.bytePosition + targetBufferView.length;
		this.alloc(targetBufferView.length);
		for (let i = this.bytePosition; i < newPosition; i++) {
			this._dataView.setUint8(i, targetBufferView[i - this.bytePosition]);
		}
		this.bytePosition = newPosition;
		this.trim();
	}
	write(bytes) {
		const targetBufferView = new Uint8Array(bytes);
		const newPosition = this.bytePosition + targetBufferView.length;
		this.alloc(targetBufferView.length);
		for (let i = this.bytePosition; i < newPosition; i++) {
			this._dataView.setUint8(i, targetBufferView[i - this.bytePosition]);
		}
		this.bytePosition = newPosition;
	}
	writeString(str) {
		let utf8Data = stringToUTF8(str);
		this.write(utf8Data);
	}
	writeByte(byte) {
		this.alloc(1)._dataView.setUint8(this.bytePosition, byte);
		this.bytePosition++;
	}
	writeInt(number) {
		this.alloc(1)._dataView.setInt8(this.bytePosition, number);
		this.bytePosition++;
	}
	writeUInt(number) {
		this.alloc(1)._dataView.setUint8(this.bytePosition, number);
		this.bytePosition++;
	}
	writeInt16(number) {
		this.alloc(2)._dataView.setInt16(this.bytePosition, number, true);
		this.bytePosition += 2;
	}
	writeUInt16(number) {
		this.alloc(2)._dataView.setUint16(this.bytePosition, number, true);
		this.bytePosition += 2;
	}
	writeInt32(number) {
		this.alloc(4)._dataView.setInt32(this.bytePosition, number, true);
		this.bytePosition += 4;
	}
	writeUInt32(number) {
		this.alloc(4)._dataView.setUint32(this.bytePosition, number, true);
		this.bytePosition += 4;
	}
	writeSingle(number) {
		this.alloc(4)._dataView.setFloat32(this.bytePosition, number, true);
		this.bytePosition += 4;
	}
	writeDouble(number) {
		this.alloc(8)._dataView.setFloat64(this.bytePosition, number, true);
		this.bytePosition += 8;
	}
	write7BitNumber(number) {
		this.alloc(2);
		do {
			let byte = number & 0x7F;
			number = number >> 7;
			if (number) byte |= 0x80;
			this._dataView.setUint8(this.bytePosition, byte);
			this.bytePosition++;
		} while (number);
	}
}

/** @license
 *
 * This file is heavily based on MonoGame's implementation of their LzxDecoder attributed to Ali Scissons
 * which is derived from libmspack by Stuart Cole.
 *
 * (C) 2003-2004 Stuart Caie.
 * (C) 2011 Ali Scissons.
 * (C) 2017 James Stine.
 *
 * The LZX method was created by Johnathan Forbes and Tomi Poutanen, adapted by Microsoft Corporation.
 *
 * 
 * GNU LESSER GENERAL PUBLIC LICENSE version 2.1
 * LzxDecoder is free software; you can redistribute it and/or modify it under
 * the terms of the GNU Lesser General Public License (LGPL) version 2.1 
 *
 * MICROSOFT PUBLIC LICENSE
 * This source code a derivative on LzxDecoder and is subject to the terms of the Microsoft Public License (Ms-PL). 
 *	
 * Redistribution and use in source and binary forms, with or without modification, 
 * is permitted provided that redistributions of the source code retain the above 
 * copyright notices and this file header. 
 *	
 * Additional copyright notices should be appended to the list above. 
 * 
 * For details, see <http://www.opensource.org/licenses/ms-pl.html>.
 *
 *
 * I made the mistake of not including this license years ago. Big thanks to everyone involved and license has now been
 * acknowleded properly as it should have been back in 2017.
 *
 * Resources:
 *
 * cabextract/libmspack - http://http://www.cabextract.org.uk/
 * MonoGame LzxDecoder.cs - https://github.com/MonoGame/MonoGame/blob/master/MonoGame.Framework/Content/LzxDecoder.cs
 *
 */
const MIN_MATCH = 2;
const NUM_CHARS = 256;
const BLOCKTYPE = {
	INVALID: 0,
	VERBATIM: 1,
	ALIGNED: 2,
	UNCOMPRESSED: 3
};
const PRETREE_NUM_ELEMENTS = 20;
const ALIGNED_NUM_ELEMENTS = 8;
const NUM_PRIMARY_LENGTHS = 7;
const NUM_SECONDARY_LENGTHS = 249;
const PRETREE_MAXSYMBOLS = PRETREE_NUM_ELEMENTS;
const PRETREE_TABLEBITS = 6;
const MAINTREE_MAXSYMBOLS = NUM_CHARS + 50 * 8;
const MAINTREE_TABLEBITS = 12;
const LENGTH_MAXSYMBOLS = NUM_SECONDARY_LENGTHS + 1;
const LENGTH_TABLEBITS = 12;
const ALIGNED_MAXSYMBOLS = ALIGNED_NUM_ELEMENTS;
const ALIGNED_TABLEBITS = 7;
class Lzx {
	constructor(window_bits) {
		this.window_size = 1 << window_bits;
		if (window_bits < 15 || window_bits > 21) throw new XnbError('Window size out of range!');
		if (!Lzx.extra_bits.length) {
			for (let i = 0, j = 0; i <= 50; i += 2) {
				Lzx.extra_bits[i] = Lzx.extra_bits[i + 1] = j;
				if (i != 0 && j < 17) j++;
			}
		}
		if (!Lzx.position_base.length) {
			for (let i = 0, j = 0; i <= 50; i++) {
				Lzx.position_base[i] = j;
				j += 1 << Lzx.extra_bits[i];
			}
		}
		const posn_slots = window_bits == 21 ? 50 : window_bits == 20 ? 42 : window_bits << 1;
		this.R0 = this.R1 = this.R2 = 1;
		this.main_elements = NUM_CHARS + (posn_slots << 3);
		this.header_read = false;
		this.block_remaining = 0;
		this.block_type = BLOCKTYPE.INVALID;
		this.window_posn = 0;
		this.pretree_table = [];
		this.pretree_len = [];
		this.aligned_table = [];
		this.aligned_len = [];
		this.length_table = [];
		this.length_len = [];
		this.maintree_table = [];
		this.maintree_len = [];
		for (let i = 0; i < MAINTREE_MAXSYMBOLS; i++) this.maintree_len[i] = 0;
		for (let i = 0; i < NUM_SECONDARY_LENGTHS; i++) this.length_len[i] = 0;
		this.win = [];
	}
	decompress(buffer, frame_size, block_size) {
		if (!this.header_read) {
			const intel = buffer.readLZXBits(1);
			if (intel != 0) throw new XnbError("Intel E8 Call found, invalid for XNB files.");
			this.header_read = true;
		}
		let togo = frame_size;
		while (togo > 0) {
			if (this.block_remaining == 0) {
				this.block_type = buffer.readLZXBits(3);
				const hi = buffer.readLZXBits(16);
				const lo = buffer.readLZXBits(8);
				this.block_remaining = hi << 8 | lo;
				switch (this.block_type) {
					case BLOCKTYPE.ALIGNED:
						for (let i = 0; i < 8; i++) this.aligned_len[i] = buffer.readLZXBits(3);
						this.aligned_table = this.decodeTable(ALIGNED_MAXSYMBOLS, ALIGNED_TABLEBITS, this.aligned_len);
					case BLOCKTYPE.VERBATIM:
						this.readLengths(buffer, this.maintree_len, 0, 256);
						this.readLengths(buffer, this.maintree_len, 256, this.main_elements);
						this.maintree_table = this.decodeTable(MAINTREE_MAXSYMBOLS, MAINTREE_TABLEBITS, this.maintree_len);
						this.readLengths(buffer, this.length_len, 0, NUM_SECONDARY_LENGTHS);
						this.length_table = this.decodeTable(LENGTH_MAXSYMBOLS, LENGTH_TABLEBITS, this.length_len);
						break;
					case BLOCKTYPE.UNCOMPRESSED:
						buffer.align();
						this.R0 = buffer.readInt32();
						this.R1 = buffer.readInt32();
						this.R2 = buffer.readInt32();
						break;
					default:
						throw new XnbError("Invalid Blocktype Found: ".concat(this.block_type));
				}
			}
			let this_run = this.block_remaining;
			while ((this_run = this.block_remaining) > 0 && togo > 0) {
				if (this_run > togo) this_run = togo;
				togo -= this_run;
				this.block_remaining -= this_run;
				this.window_posn &= this.window_size - 1;
				if (this.window_posn + this_run > this.window_size) throw new XnbError('Cannot run outside of window frame.');
				switch (this.block_type) {
					case BLOCKTYPE.ALIGNED:
						while (this_run > 0) {
							let main_element = this.readHuffSymbol(buffer, this.maintree_table, this.maintree_len, MAINTREE_MAXSYMBOLS, MAINTREE_TABLEBITS);
							if (main_element < NUM_CHARS) {
								this.win[this.window_posn++] = main_element;
								this_run--;
								continue;
							}
							main_element -= NUM_CHARS;
							let length_footer;
							let match_length = main_element & NUM_PRIMARY_LENGTHS;
							if (match_length == NUM_PRIMARY_LENGTHS) {
								length_footer = this.readHuffSymbol(buffer, this.length_table, this.length_len, LENGTH_MAXSYMBOLS, LENGTH_TABLEBITS);
								match_length += length_footer;
							}
							match_length += MIN_MATCH;
							let match_offset = main_element >> 3;
							if (match_offset > 2) {
								let extra = Lzx.extra_bits[match_offset];
								match_offset = Lzx.position_base[match_offset] - 2;
								if (extra > 3) {
									extra -= 3;
									let verbatim_bits = buffer.readLZXBits(extra);
									match_offset += verbatim_bits << 3;
									let aligned_bits = this.readHuffSymbol(buffer, this.aligned_table, this.aligned_len, ALIGNED_MAXSYMBOLS, ALIGNED_TABLEBITS);
									match_offset += aligned_bits;
								} else if (extra == 3) {
									match_offset += this.readHuffSymbol(buffer, this.aligned_table, this.aligned_len, ALIGNED_MAXSYMBOLS, ALIGNED_TABLEBITS);
								} else if (extra > 0) match_offset += buffer.readLZXBits(extra);else match_offset = 1;
								this.R2 = this.R1;
								this.R1 = this.R0;
								this.R0 = match_offset;
							} else if (match_offset === 0) {
								match_offset = this.R0;
							} else if (match_offset == 1) {
								match_offset = this.R1;
								this.R1 = this.R0;
								this.R0 = match_offset;
							} else {
								match_offset = this.R2;
								this.R2 = this.R0;
								this.R0 = match_offset;
							}
							let rundest = this.window_posn;
							let runsrc;
							this_run -= match_length;
							if (this.window_posn >= match_offset) runsrc = rundest - match_offset;else {
								runsrc = rundest + (this.window_size - match_offset);
								let copy_length = match_offset - this.window_posn;
								if (copy_length < match_length) {
									match_length -= copy_length;
									this.window_posn += copy_length;
									while (copy_length-- > 0) this.win[rundest++] = this.win[runsrc++];
									runsrc = 0;
								}
							}
							this.window_posn += match_length;
							while (match_length-- > 0) this.win[rundest++] = this.win[runsrc++];
						}
						break;
					case BLOCKTYPE.VERBATIM:
						while (this_run > 0) {
							let main_element = this.readHuffSymbol(buffer, this.maintree_table, this.maintree_len, MAINTREE_MAXSYMBOLS, MAINTREE_TABLEBITS);
							if (main_element < NUM_CHARS) {
								this.win[this.window_posn++] = main_element;
								this_run--;
								continue;
							}
							main_element -= NUM_CHARS;
							let length_footer;
							let match_length = main_element & NUM_PRIMARY_LENGTHS;
							if (match_length == NUM_PRIMARY_LENGTHS) {
								length_footer = this.readHuffSymbol(buffer, this.length_table, this.length_len, LENGTH_MAXSYMBOLS, LENGTH_TABLEBITS);
								match_length += length_footer;
							}
							match_length += MIN_MATCH;
							let match_offset = main_element >> 3;
							if (match_offset > 2) {
								if (match_offset != 3) {
									let extra = Lzx.extra_bits[match_offset];
									let verbatim_bits = buffer.readLZXBits(extra);
									match_offset = Lzx.position_base[match_offset] - 2 + verbatim_bits;
								} else match_offset = 1;
								this.R2 = this.R1;
								this.R1 = this.R0;
								this.R0 = match_offset;
							} else if (match_offset === 0) {
								match_offset = this.R0;
							} else if (match_offset == 1) {
								match_offset = this.R1;
								this.R1 = this.R0;
								this.R0 = match_offset;
							} else {
								match_offset = this.R2;
								this.R2 = this.R0;
								this.R0 = match_offset;
							}
							let rundest = this.window_posn;
							let runsrc;
							this_run -= match_length;
							if (this.window_posn >= match_offset) runsrc = rundest - match_offset;else {
								runsrc = rundest + (this.window_size - match_offset);
								let copy_length = match_offset - this.window_posn;
								if (copy_length < match_length) {
									match_length -= copy_length;
									this.window_posn += copy_length;
									while (copy_length-- > 0) this.win[rundest++] = this.win[runsrc++];
									runsrc = 0;
								}
							}
							this.window_posn += match_length;
							while (match_length-- > 0) this.win[rundest++] = this.win[runsrc++];
						}
						break;
					case BLOCKTYPE.UNCOMPRESSED:
						if (buffer.bytePosition + this_run > block_size) throw new XnbError('Overrun!' + block_size + ' ' + buffer.bytePosition + ' ' + this_run);
						for (let i = 0; i < this_run; i++) this.win[window_posn + i] = buffer.buffer[buffer.bytePosition + i];
						buffer.bytePosition += this_run;
						this.window_posn += this_run;
						break;
					default:
						throw new XnbError('Invalid blocktype specified!');
				}
			}
		}
		if (togo != 0) throw new XnbError('EOF reached with data left to go.');
		buffer.align();
		const start_window_pos = (this.window_posn == 0 ? this.window_size : this.window_posn) - frame_size;
		return this.win.slice(start_window_pos, start_window_pos + frame_size);
	}
	readLengths(buffer, table, first, last) {
		for (let i = 0; i < 20; i++) this.pretree_len[i] = buffer.readLZXBits(4);
		this.pretree_table = this.decodeTable(PRETREE_MAXSYMBOLS, PRETREE_TABLEBITS, this.pretree_len);
		for (let i = first; i < last;) {
			let symbol = this.readHuffSymbol(buffer, this.pretree_table, this.pretree_len, PRETREE_MAXSYMBOLS, PRETREE_TABLEBITS);
			if (symbol == 17) {
				let zeros = buffer.readLZXBits(4) + 4;
				while (zeros-- != 0) table[i++] = 0;
			} else if (symbol == 18) {
				let zeros = buffer.readLZXBits(5) + 20;
				while (zeros-- != 0) table[i++] = 0;
			} else if (symbol == 19) {
				let same = buffer.readLZXBits(1) + 4;
				symbol = this.readHuffSymbol(buffer, this.pretree_table, this.pretree_len, PRETREE_MAXSYMBOLS, PRETREE_TABLEBITS);
				symbol = table[i] - symbol;
				if (symbol < 0) symbol += 17;
				while (same-- != 0) table[i++] = symbol;
			} else {
				symbol = table[i] - symbol;
				if (symbol < 0) symbol += 17;
				table[i++] = symbol;
			}
		}
		return table;
	}
	decodeTable(symbols, bits, length) {
		let table = [];
		let pos = 0;
		let table_mask = 1 << bits;
		let bit_mask = table_mask >> 1;
		for (let bit_num = 1; bit_num <= bits; bit_num++) {
			for (let symbol = 0; symbol < symbols; symbol++) {
				if (length[symbol] == bit_num) {
					let leaf = pos;
					if ((pos += bit_mask) > table_mask) {
						throw new XnbError('Overrun table!');
					}
					let fill = bit_mask;
					while (fill-- > 0) table[leaf++] = symbol;
				}
			}
			bit_mask >>= 1;
		}
		if (pos == table_mask) return table;
		for (let symbol = pos; symbol < table_mask; symbol++) table[symbol] = 0xFFFF;
		let next_symbol = table_mask >> 1 < symbols ? symbols : table_mask >> 1;
		pos <<= 16;
		table_mask <<= 16;
		bit_mask = 1 << 15;
		for (let bit_num = bits + 1; bit_num <= 16; bit_num++) {
			for (let symbol = 0; symbol < symbols; symbol++) {
				if (length[symbol] != bit_num) continue;
				let leaf = pos >> 16;
				for (let fill = 0; fill < bit_num - bits; fill++) {
					if (table[leaf] == 0xFFFF) {
						table[next_symbol << 1] = 0xFFFF;
						table[(next_symbol << 1) + 1] = 0xFFFF;
						table[leaf] = next_symbol++;
					}
					leaf = table[leaf] << 1;
					if (pos >> 15 - fill & 1) leaf++;
				}
				table[leaf] = symbol;
				if ((pos += bit_mask) > table_mask) throw new XnbError('Overrun table during decoding.');
			}
			bit_mask >>= 1;
		}
		if (pos == table_mask) return table;
		throw new XnbError('Decode table did not reach table mask.');
	}
	readHuffSymbol(buffer, table, length, symbols, bits) {
		let bit = buffer.peekLZXBits(32) >>> 0;
		let i = table[buffer.peekLZXBits(bits)];
		if (i >= symbols) {
			let j = 1 << 32 - bits;
			do {
				j >>= 1;
				i <<= 1;
				i |= (bit & j) != 0 ? 1 : 0;
				if (j == 0) return 0;
			} while ((i = table[i]) >= symbols);
		}
		buffer.bitPosition += length[i];
		return i;
	}
	set RRR(X) {
		if (this.R0 != X && this.R1 != X && this.R2 != X) {
			this.R2 = this.R1;
			this.R1 = this.R0;
			this.R0 = X;
		} else if (this.R1 == X) {
			let R1 = this.R1;
			this.R1 = this.R0;
			this.R0 = R1;
		} else if (this.R2 == X) {
			let R2 = this.R2;
			this.R2 = this.R0;
			this.R0 = R2;
		}
	}
}
Lzx.position_base = [];
Lzx.extra_bits = [];

class Presser {
	static decompress(buffer, compressedTodo, decompressedTodo) {
		let pos = 0;
		let block_size;
		let frame_size;
		const lzx = new Lzx(16);
		let decompressed = new BufferWriter(decompressedTodo);
		while (pos < compressedTodo) {
			const flag = buffer.readByte();
			if (flag == 0xFF) {
				frame_size = buffer.readLZXInt16();
				block_size = buffer.readLZXInt16();
				pos += 5;
			} else {
				buffer.seek(-1);
				block_size = buffer.readLZXInt16(this.buffer);
				frame_size = 0x8000;
				pos += 2;
			}
			if (block_size == 0 || frame_size == 0) break;
			if (block_size > 0x10000 || frame_size > 0x10000) throw new XnbError('Invalid size read in compression content.');
			decompressed.write(lzx.decompress(buffer, frame_size, block_size));
			pos += block_size;
		}
		console.log('File has been successfully decompressed!');
		decompressed.trim();
		return decompressed.buffer;
	}
}

const minMatch = 4;
const mlBits = 4;
const mlMask = (1 << mlBits) - 1;
const runBits = 4;
const runMask = (1 << runBits) - 1;
function decompressBlock(src, dst) {
	let sIndex = arguments.length > 2 && arguments[2] !== undefined ? arguments[2] : 0;
	let sLength = arguments.length > 3 && arguments[3] !== undefined ? arguments[3] : src.length - 2 * sIndex;
	let dIndex = arguments.length > 4 && arguments[4] !== undefined ? arguments[4] : 0;
	var mLength, mOffset, sEnd, n, i;
	var hasCopyWithin = dst.copyWithin !== undefined && dst.fill !== undefined;
	sEnd = sIndex + sLength;
	while (sIndex < sEnd) {
		var token = src[sIndex++];
		var literalCount = token >> 4;
		if (literalCount > 0) {
			if (literalCount === 0xf) {
				while (true) {
					literalCount += src[sIndex];
					if (src[sIndex++] !== 0xff) {
						break;
					}
				}
			}
			for (n = sIndex + literalCount; sIndex < n;) {
				dst[dIndex++] = src[sIndex++];
			}
		}
		if (sIndex >= sEnd) {
			break;
		}
		mLength = token & 0xf;
		mOffset = src[sIndex++] | src[sIndex++] << 8;
		if (mLength === 0xf) {
			while (true) {
				mLength += src[sIndex];
				if (src[sIndex++] !== 0xff) {
					break;
				}
			}
		}
		mLength += minMatch;
		if (hasCopyWithin && mOffset === 1) {
			dst.fill(dst[dIndex - 1] | 0, dIndex, dIndex + mLength);
			dIndex += mLength;
		} else if (hasCopyWithin && mOffset > mLength && mLength > 31) {
			dst.copyWithin(dIndex, dIndex - mOffset, dIndex - mOffset + mLength);
			dIndex += mLength;
		} else {
			for (i = dIndex - mOffset, n = i + mLength; i < n;) {
				dst[dIndex++] = dst[i++] | 0;
			}
		}
	}
	return dIndex;
}
window.XnbCodec={BufferReader,Presser,decompressBlock};
})();
