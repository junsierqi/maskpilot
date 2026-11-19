import assert from "node:assert/strict";
import { inflateSync } from "node:zlib";

export function pngCrc32(bytes) {
  let crc=0xffffffff;
  for(const byte of bytes){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  return (~crc)>>>0;
}

/** Independent lossless pixels for tiny controlled browser captures, not a product decoder. */
export function decodeControlledPng(input) {
  return decodePng(input, 16, 256, 65536);
}

/** Separate bounds for owned full-viewport fixtures; tiny carrier samples keep their limits. */
export function decodeControlledScreenshot(input) {
  return decodePng(input, 4096, 16 * 1024 * 1024, 3 * 1024 * 1024);
}

function decodePng(input, maximumDimension, maximumPixels, maximumBytes) {
  const bytes=Buffer.from(input);assert.ok(bytes.length>=45&&bytes.length<=maximumBytes);
  assert.deepEqual(bytes.subarray(0,8),Buffer.from([137,80,78,71,13,10,26,10]));
  let offset=8,header,ended=false;const compressed=[];
  while(offset<bytes.length){
    assert.ok(offset+12<=bytes.length);const length=bytes.readUInt32BE(offset),end=offset+12+length;assert.ok(end<=bytes.length);
    const type=bytes.toString("ascii",offset+4,offset+8),data=bytes.subarray(offset+8,end-4);
    assert.equal(pngCrc32(bytes.subarray(offset+4,end-4)),bytes.readUInt32BE(end-4),"PNG chunk checksum");
    if(type==="IHDR"){assert.equal(offset,8);assert.equal(length,13);assert.equal(header,undefined);header=Buffer.from(data);}
    else if(type==="IDAT"){assert.ok(header&&!ended);compressed.push(data);}
    else if(type==="IEND"){assert.equal(length,0);assert.equal(end,bytes.length);ended=true;}
    offset=end;
  }
  assert.ok(header&&ended&&compressed.length);const width=header.readUInt32BE(0),height=header.readUInt32BE(4),bitDepth=header[8],colorType=header[9];
  assert.ok(width>0&&width<=maximumDimension&&height>0&&height<=maximumDimension&&width*height<=maximumPixels);assert.ok([8,16].includes(bitDepth));assert.ok([2,6].includes(colorType));
  assert.deepEqual([...header.subarray(10)],[0,0,0],"Controlled PNG must use standard compression/filtering without interlace");
  const channels=colorType===6?4:3,bpp=channels*(bitDepth/8),stride=width*bpp,expected=(stride+1)*height;
  const inflated=inflateSync(Buffer.concat(compressed),{maxOutputLength:expected});assert.equal(inflated.length,expected);
  const rows=[];
  const paeth=(left,up,corner)=>{const p=left+up-corner,a=Math.abs(p-left),b=Math.abs(p-up),c=Math.abs(p-corner);return a<=b&&a<=c?left:b<=c?up:corner;};
  for(let y=0;y<height;y++){
    const start=y*(stride+1),filter=inflated[start];assert.ok(filter<=4);const row=Buffer.alloc(stride),previous=rows[y-1];
    for(let x=0;x<stride;x++){
      const left=x>=bpp?row[x-bpp]:0,up=previous?.[x]??0,corner=x>=bpp?(previous?.[x-bpp]??0):0;
      const prediction=[0,left,up,Math.floor((left+up)/2),paeth(left,up,corner)][filter];row[x]=(inflated[start+1+x]+prediction)&255;
    }
    rows.push(row);
  }
  const pixels=[],maximum=bitDepth===16?65535:255;
  for(const row of rows)for(let x=0;x<width;x++)for(let c=0;c<4;c++)pixels.push(c===3&&channels===3?maximum:bitDepth===16?row.readUInt16BE(x*bpp+c*2):row[x*bpp+c]);
  return {width,height,bitDepth,pixels};
}
