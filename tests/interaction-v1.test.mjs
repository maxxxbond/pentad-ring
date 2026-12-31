import test from 'node:test';
import assert from 'node:assert/strict';
import * as Interaction from '../shell/logic/interaction-v1.mjs';
import * as Host from '../shell/logic/ring.mjs';

test('host exports the same geometry and hit-test implementation', () => {
  for (const key of ['SLOTS','MAX_GROUP','GEOMETRY','slotAngle','subAngle','piecePath','slotPath','subPath','rimPath','pick','chosen','centreFor','labelPlace','keyboardBack'])
    assert.equal(Host[key], Interaction[key], key);
  for (let i=0;i<Interaction.SLOTS;i++) {
    const a=Interaction.slotAngle(i);
    assert.equal(Interaction.placeAt(100*Math.cos(a),100*Math.sin(a)),i);
  }
  assert.equal(Interaction.placeAt(0,0),-1);
});

test('host supplies readiness, independent of geometry or action kind', () => {
  const items = [{kind:'action',id:'shell-only'},null,{kind:'group',items:[{kind:'action',id:'missing'},{kind:'action',id:'shell-child'}]}];
  const none={slot:-1,sub:-1,group:-1};
  const ready=item=>item.id!=='missing';
  assert.deepEqual(Interaction.keyboardStep(none,items,1,ready),{slot:0,sub:-1,group:-1});
  assert.deepEqual(Interaction.keyboardStep(none,items,-1,ready),{slot:2,sub:-1,group:2});
  assert.deepEqual(Interaction.keyboardEnterGroup({slot:2,sub:-1,group:2},items,ready),{slot:2,sub:1,group:2});
  assert.deepEqual(Interaction.keyboardStep(none,items,1,()=>false),none);
});

test('label layout fits the visible viewport and keeps an available anchor', () => {
  const centre={x:500,y:400},viewport={x:0,y:0,width:1000,height:800};
  for(let i=0;i<8;i++){
    const place=Interaction.labelPlace(Interaction.slotAngle(i),176);
    const expected={
      x:Math.round(centre.x+place.x-(place.side==='left'?160:place.side==='right'?0:80)),
      y:Math.round(centre.y+place.y-(place.side==='above'?32:place.side==='below'?0:16)),
      width:160,height:32
    };
    assert.deepEqual(Interaction.labelLayout(centre,place,176,160,32,viewport),expected);
  }
  for(const [w,h] of [[320,200],[360,800],[800,360],[1280,720],[1920,1080]]){
    const viewport={x:-0.75,y:0.25,width:w,height:h};
    for(const [x,y] of [[0,0],[w-1,0],[0,h-1],[w-1,h-1],[w/2,h/2]]){
      const centre=Interaction.centreFor(x,y,w,h);
      for(const radius of [112,176])for(let i=0;i<32;i++)for(const desired of [80,160,360,600]){
        const place=Interaction.labelPlace(i*Math.PI/16,radius);
        const box=Interaction.labelLayout(centre,place,radius,desired,32,viewport);
        assert.ok(box.width<=360 && box.width<=desired && box.height===32);
        assert.ok(box.x>=viewport.x+4 && box.y>=viewport.y+4);
        assert.ok(box.x+box.width<=viewport.x+w-4 && box.y+box.height<=viewport.y+h-4);
      }
    }
  }
  assert.deepEqual(Interaction.labelLayout(centre,{x:0,y:0,side:'above'},112,600,32,{x:0,y:0,width:0,height:0}),{x:0,y:0,width:0,height:0});
  // A label pointing right near the right edge can flip to a clear position.
  const edge={x:816,y:400};
  const box=Interaction.labelLayout(edge,Interaction.labelPlace(0,176),176,340,32,viewport);
  const dx=Math.max(box.x-edge.x,0,edge.x-box.x-box.width);
  const dy=Math.max(box.y-edge.y,0,edge.y-box.y-box.height);
  assert.ok(dx*dx+dy*dy>=180*180);
});

test('adaptive geometry fits small logical outputs and preserves the 1:1 menu', () => {
  for (const [width,height] of [[1920,1080],[1536,864],[960,540],[368,368],[320,200],[360,800],[800,320],[220,220]]) {
    const scale=Interaction.geometryScaleFor(width,height);
    assert.ok(scale>0 && scale<=1);
    if(Math.min(width,height)>=368)assert.equal(scale,1);
    for(const [x,y] of [[0,0],[width-1,0],[0,height-1],[width-1,height-1],[width/2,height/2]]) {
      const centre=Interaction.centreFor(x,y,width,height,scale);
      const reach=(Interaction.GEOMETRY.subOuter+Interaction.GEOMETRY.lift)*scale;
      assert.ok(centre.x>=reach && centre.y>=reach && centre.x+reach<=width && centre.y+reach<=height);
      if(scale===1)assert.deepEqual(centre,Interaction.centreFor(x,y,width,height));
    }
    const slots=Array.from({length:8},(_,i)=>({kind:'group',items:[{kind:'command',command:'fixture'},{kind:'command',command:'fixture2'}]}));
    for(let i=0;i<8;i++){
      const angle=Interaction.slotAngle(i);
      for(const radius of [10,76,112,150,260]) {
        const dx=radius*Math.cos(angle),dy=radius*Math.sin(angle);
        assert.deepEqual(Interaction.pick(dx*scale/scale,dy*scale/scale,slots,-1),Interaction.pick(dx,dy,slots,-1));
      }
      for(let j=0;j<2;j++){
        const a=Interaction.subAngle(i,j,2),x=148*Math.cos(a),y=148*Math.sin(a);
        assert.deepEqual(Interaction.pick(x*scale/scale,y*scale/scale,slots,i),Interaction.pick(x,y,slots,i));
      }
    }
  }
  assert.equal(Interaction.geometryScaleFor(0,200),1);
  assert.equal(Interaction.geometryScaleFor(NaN,200),1);
});
