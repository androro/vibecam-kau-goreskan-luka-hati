// Match object-fit: cover and the mirrored live camera exactly; overlay is not mirrored.
export async function captureFrame(video,overlay,stage){
  if(video.readyState<2||!video.videoWidth)throw new Error('Frame kamera belum tersedia.');
  const sw=stage.clientWidth,sh=stage.clientHeight;if(!sw||!sh)throw new Error('Area kamera belum tersedia.');
  const vw=video.videoWidth,vh=video.videoHeight,ratio=sw/sh;let cw=vw,ch=vh;
  if(vw/vh>ratio)cw=vh*ratio;else ch=vw/ratio;
  const out=document.createElement('canvas'),scale=Math.min(2,1600/Math.max(sw,sh),Math.min(cw/sw,ch/sh));out.width=Math.max(1,Math.round(sw*scale));out.height=Math.max(1,Math.round(sh*scale));
  const c=out.getContext('2d');c.save();c.translate(out.width,0);c.scale(-1,1);c.drawImage(video,(vw-cw)/2,(vh-ch)/2,cw,ch,0,0,out.width,out.height);c.restore();c.drawImage(overlay,0,0,out.width,out.height);
  return new Promise((resolve,reject)=>out.toBlob(blob=>blob?resolve(blob):reject(new Error('Tidak dapat membuat foto.')),'image/png'));
}
