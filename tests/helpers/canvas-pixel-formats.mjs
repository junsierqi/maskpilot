import assert from "node:assert/strict";
import {decodeControlledPng} from "./controlled-png.mjs";

/** Neutral browser observation, serialized into each actual page or worker. */
export async function canvasPixelFormatSnapshot({sample="sdr"}={}) {
  const formats=["rgba-unorm8","rgba-float16","rgba-float32"];
  const palette=sample==="hdr"?[1.5,.5,.75,1,-.25,.125,.875,1,.5,1.5,-.5,.5,.75,.5,.25,0]
    :sample==="special"?[Infinity,.5,.75,1,NaN,.125,.875,1,-0,1,.5,1,-Infinity,.5,.25,1]
    :[.25123,.50234,.75345,1,1,.25,.5,1,0,1,.5,1,.75,.5,.25,0];
  const bits=data=>Array.from(data instanceof Uint8ClampedArray?data:data.constructor.name==="Float16Array"
    ?new Uint16Array(data.buffer,data.byteOffset,data.length):new Uint32Array(data.buffer,data.byteOffset,data.length));
  const values=data=>Array.from(data,value=>Number.isNaN(value)?"NaN":value===Infinity?"Infinity":value===-Infinity?"-Infinity":Object.is(value,-0)?"-0":value);
  async function observe(format,offscreen){
    const Constructor=format==="rgba-unorm8"?Uint8ClampedArray:format==="rgba-float16"?globalThis.Float16Array:Float32Array;
    if(!Constructor)return {available:false,reason:"Native typed array unavailable"};
    let canvas;
    try{
      const source=new Constructor(format==="rgba-unorm8"?palette.map(value=>value*255):palette);
      const image=new ImageData(source,2,2,{colorSpace:"srgb",pixelFormat:format});
      if(format!=="rgba-unorm8"&&image.pixelFormat!==format)return {available:false,observedType:image.data.constructor.name,observedFormat:image.pixelFormat??null,reason:"Requested native pixelFormat contract unavailable"};
      canvas=offscreen?new OffscreenCanvas(2,2):Object.assign(document.createElement("canvas"),{width:2,height:2});
      const context=canvas.getContext("2d",{colorSpace:"srgb",colorType:format==="rgba-unorm8"?"unorm8":"float16",willReadFrequently:true});
      if(!context)throw Error("Controlled native2D context unavailable");
      const sourceBefore=bits(source);context.putImageData(image,0,0);
      const read=()=>{const data=context.getImageData(0,0,2,2,{colorSpace:"srgb",pixelFormat:format});return {type:data.data.constructor.name,pixelFormat:data.pixelFormat??null,values:values(data.data),bits:bits(data.data)};};
      const first=read(),second=read();
      const encode=()=>canvas.convertToBlob?canvas.convertToBlob({type:"image/png"}):new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      const png=await encode(),repeated=await encode();if(!png||!repeated||png.size>65536||repeated.size>65536)throw Error("Controlled PNG encoding unavailable");
      const pngs=[{route:canvas.convertToBlob?"convertToBlob":"toBlob",bytes:Array.from(new Uint8Array(await png.arrayBuffer()))}];
      if(canvas.toDataURL)pngs.push({route:"toDataURL",bytes:Array.from(Uint8Array.from(atob(canvas.toDataURL("image/png").split(",")[1]),c=>c.charCodeAt(0)))});
      return {available:true,contextAttributes:context.getContextAttributes?.()??{},sourceBefore,sourceAfter:bits(source),first,second,afterEncoding:read(),pngs,repeatedPng:Array.from(new Uint8Array(await repeated.arrayBuffer()))};
    }catch(error){return {available:false,reason:error.name+": "+error.message};}
    finally{if(canvas){canvas.width=0;canvas.height=0;}}
  }
  const result={};
  for(const format of formats){
    result[format]={primary:await observe(format,typeof document==="undefined")};
    if(typeof document!=="undefined"&&typeof OffscreenCanvas!=="undefined")result[format].offscreen=await observe(format,true);
  }
  return result;
}

export function assertCanvasPixelFormats(stable,native,major) {
  assert.ok([122,149].includes(major),"Pixel format qualification is scoped to the two selected kernels");
  const numeric=value=>value==="NaN"?NaN:value==="Infinity"?Infinity:value==="-Infinity"?-Infinity:value==="-0"?-0:value;
  const scalarBits=(value,format)=>format==="rgba-unorm8"?value:format==="rgba-float16"?new Uint16Array(new Float16Array([value]).buffer)[0]:new Uint32Array(new Float32Array([value]).buffer)[0];
  for(const [context,formats] of Object.entries(native))for(const [format,targets] of Object.entries(formats))for(const [target,base] of Object.entries(targets)){
    const actual=stable[context][format][target],label=context+"/"+format+"/"+target;
    if(major===122&&format!=="rgba-unorm8"){
      assert.equal(base.available,false,label+"/native122 unsupported control");assert.equal(actual.available,false,label+"/stable122 unsupported control");continue;
    }
    assert.equal(base.available,true,label+"/native: "+base.reason);assert.equal(actual.available,true,label+"/stable: "+actual.reason);
    assert.deepEqual(actual.first.bits,stable.page[format].primary.first.bits,label+"/same Profile native context consistency");
    assert.deepEqual(base.first.bits,native.page[format].primary.first.bits,label+"/native context control");
    const type=format==="rgba-unorm8"?"Uint8ClampedArray":format==="rgba-float16"?"Float16Array":"Float32Array";
    for(const result of [base,actual]){
      assert.equal(result.first.type,type,label);assert.deepEqual(result.sourceBefore,result.sourceAfter,label+"/original ImageData preserved");
      assert.deepEqual(result.first,result.second,label+"/repeated native reads");assert.deepEqual(result.first,result.afterEncoding,label+"/encoding cannot mutate the canvas");
      assert.deepEqual(result.pngs[0].bytes,result.repeatedPng,label+"/stable native encoding");
    }
    assert.equal(actual.first.bits.length,16);assert.equal(base.first.bits.length,16);
    for(let i=0;i<16;i++){
      const value=numeric(base.first.values[i]),delta=[1,-1,0,1][Math.floor(i/4)];let expected=base.first.bits[i];
      if(i%4===0&&delta!==0&&Number.isFinite(value)){
        let changed=format==="rgba-unorm8"?value+delta:Math.fround(value+Math.fround(delta/255));
        if(format==="rgba-unorm8")changed=Math.max(0,Math.min(255,changed));
        else if(value>=0&&value<=1)changed=Math.max(0,Math.min(1,changed));
        expected=scalarBits(changed,format);
      }
      assert.equal(actual.first.bits[i],expected,label+"/component"+i);
    }
    for(let route=0;route<base.pngs.length;route++){
      assert.equal(actual.pngs[route].route,base.pngs[route].route,label);
      const off=decodeControlledPng(base.pngs[route].bytes),on=decodeControlledPng(actual.pngs[route].bytes);
      assert.equal(on.bitDepth,off.bitDepth,label+"/native PNG precision");assert.equal(on.width,2);assert.equal(on.height,2);
      const maximum=off.bitDepth===16?65535:255;
      for(let i=0;i<16;i++){
        if(i%4!==0){assert.equal(on.pixels[i],off.pixels[i],label+"/PNG unchanged component"+i);continue;}
        const delta=[1,-1,0,1][Math.floor(i/4)],original=numeric(base.first.values[i]);
        if(delta===0||!Number.isFinite(original)){assert.equal(on.pixels[i],off.pixels[i],label+"/PNG unchanged red"+i);continue;}
        const originalEncoded=format==="rgba-unorm8"?original:Math.round(Math.max(0,Math.min(1,original))*maximum);
        assert.ok(Math.abs(off.pixels[i]-originalEncoded)<=1,label+"/native PNG/readback quantization calibration "+i);
        let noisy=numeric(actual.first.values[i]);
        if(format!=="rgba-unorm8"&&actual.contextAttributes.colorType==="float16")noisy=new Float16Array([noisy])[0];
        const predicted=format==="rgba-unorm8"?noisy:Math.round(Math.max(0,Math.min(1,noisy))*maximum);
        assert.ok(Math.abs(on.pixels[i]-predicted)<=1,label+"/PNG red quantization "+i+": "+on.pixels[i]+" vs "+predicted);
        if(Math.abs(predicted-off.pixels[i])>=1)assert.notEqual(on.pixels[i],off.pixels[i],label+"/configured export noise must be observable");
      }
    }
  }
}
