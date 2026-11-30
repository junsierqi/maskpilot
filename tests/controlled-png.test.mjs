import "../scripts/artifacts/environment.mjs";
import assert from "node:assert/strict";
import { deflateSync } from "node:zlib";
import test from "node:test";
import {decodeControlledPng,pngCrc32} from "./helpers/controlled-png.mjs";

function fixture(depth,channels,filter){
  const pixels=depth===16?[0x1234,0x5678,0x9abc,0xdef0,0x1111,0x2222,0x3333,0x4444]:[18,86,154,222,17,34,51,68];
  const stride=channels*(depth/8),raw=Buffer.alloc((stride+1)*2);let previous=Buffer.alloc(stride);
  for(let y=0;y<2;y++){
    const row=Buffer.alloc(stride);for(let c=0;c<channels;c++)depth===16?row.writeUInt16BE(pixels[y*4+c],c*2):row[c]=pixels[y*4+c];
    raw[y*(stride+1)]=filter;
    // One pixel per row makes left/up-left zero; each filter still has a distinct valid predictor.
    for(let x=0;x<stride;x++){const predicted=filter===2||filter===4?previous[x]:filter===3?Math.floor(previous[x]/2):0;raw[y*(stride+1)+1+x]=(row[x]-predicted)&255;}
    previous=row;
  }
  const chunk=(type,data)=>{const name=Buffer.from(type),size=Buffer.alloc(4),crc=Buffer.alloc(4);size.writeUInt32BE(data.length);crc.writeUInt32BE(pngCrc32(Buffer.concat([name,data])));return Buffer.concat([size,name,data,crc]);};
  const header=Buffer.alloc(13);header.writeUInt32BE(1,0);header.writeUInt32BE(2,4);header[8]=depth;header[9]=channels===4?6:2;
  const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),chunk("IDAT",deflateSync(raw)),chunk("IEND",Buffer.alloc(0))]);
  const expected=pixels.map((v,i)=>i%4===3&&channels===3?(depth===16?65535:255):v);return {png,expected};
}

test("controlled PNG decoder preserves independent8/16-bit RGB/RGBA values across native filters",()=>{
  assert.equal(pngCrc32(Buffer.from("123456789")),0xcbf43926);
  for(const depth of [8,16])for(const channels of [3,4])for(const filter of [0,1,2,3,4]){
    const {png,expected}=fixture(depth,channels,filter);assert.deepEqual(decodeControlledPng(png),{width:1,height:2,bitDepth:depth,pixels:expected});
  }
  const known=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAAXNSR0IArs4c6QAAAA1JREFUGFdjYGBg+A8AAQQBAHAgZQsAAAAASUVORK5CYII=","base64");
  assert.deepEqual(decodeControlledPng(known),{width:1,height:1,bitDepth:8,pixels:[0,0,0,255]});
});

test("controlled PNG decoder rejects corrupt truncated oversized and invalid-filter captures",()=>{
  const {png}=fixture(16,4,0);const bad=Buffer.from(png);bad[bad.length-1]^=1;assert.throws(()=>decodeControlledPng(bad),/checksum/);
  for(const bytes of [[],png.subarray(0,png.length-1),Buffer.alloc(65537)])assert.throws(()=>decodeControlledPng(bytes));
  const broken=fixture(8,4,9).png;assert.throws(()=>decodeControlledPng(broken));
});

test("controlled PNG Paeth reconstruction handles nonzero left and corner independently",()=>{
  const chunk=(type,data)=>{const name=Buffer.from(type),size=Buffer.alloc(4),crc=Buffer.alloc(4);size.writeUInt32BE(data.length);crc.writeUInt32BE(pngCrc32(Buffer.concat([name,data])));return Buffer.concat([size,name,data,crc]);};
  const header=Buffer.alloc(13);header.writeUInt32BE(2,0);header.writeUInt32BE(2,4);header[8]=8;header[9]=6;
  // Hand-calculated Paeth residuals; the second row uses nonzero left, up and corner.
  const raw=Buffer.from([4,10,20,30,255,40,40,40,0,4,5,5,5,251,30,30,30,251]);
  const png=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",header),chunk("IDAT",deflateSync(raw)),chunk("IEND",Buffer.alloc(0))]);
  assert.deepEqual(decodeControlledPng(png),{width:2,height:2,bitDepth:8,pixels:[10,20,30,255,50,60,70,255,15,25,35,250,80,90,100,245]});
});
