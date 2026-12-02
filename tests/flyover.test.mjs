import assert from "node:assert/strict";
import test from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { Simulator } from "../src/simulator.js";
import { SharedWorld } from "../src/shared-world.js";

test("flyover moves the camera above rooftops and returns to the original player", () => {
  const s = Object.assign(Object.create(Simulator.prototype), {
    camera: new PerspectiveCamera(), player: new Vector3(12,2,34),
    keys: new Set(), stick:{x:0,z:0}, activity:{localBody:{}}, riding:true, walking:true,
    yaw:.35, pitch:.1, avatar:{pose(){}}, invalidate(){},updateChase(){},
    campus:{ground:()=>2,roofAt:()=>120},
  });
  s.toggleFlyover();
  assert.equal(s.riding,false);
  s.keys.add(" ");
  s.updateFlyover(.2,1,0,1,0);
  assert.ok(s.flyover.height>95 && s.camera.position.y>=128);
  assert.ok(s.flyover.focus.x>12);
  s.endFlyover();
  assert.deepEqual(s.player.toArray(),[12,2,34]);
  assert.equal(s.pitch,.1);
  for(const flag of ["trip","racePending","runCountdown"]){
    s[flag]=true; s.toggleFlyover();
    assert.equal(s.flyover,null,flag); s[flag]=false;
  }
});

test("observer passes boolean visibility for a peer mounting and dismounting in motion", () => {
  const member={id:"aggie",name:"Aggie",pose:[10,20,0,0]};
  const world=new SharedWorld({room:{members:new Map([["aggie",member]])},walking:true,
    camera:new PerspectiveCamera(),campus:{walkHeight:()=>0}});
  const modes=[];
  world.people.set(member.id,{x:10,z:20,visualYaw:0,name:member.name,position:new Vector3(),
    avatar:{root:{visible:true},pose(p,yaw,d,riding){modes.push(riding);}}});
  for (const mode of [0,1,0]) {
    member.pose[0]++; member.pose[3]=mode; world.update(.08);
  }
  assert.deepEqual(modes,[false,true,false]);
});
