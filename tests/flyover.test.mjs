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

test("holding flight altitude eases in, coasts to rest, and clears on interruption", () => {
  function fly(fps) {
    const sim = Object.assign(Object.create(Simulator.prototype), {
      player: new Vector3(), camera: new PerspectiveCamera(),
      keys: new Set(), stick: { x: 0, z: 0 }, activity: { localBody: {} },
      walking: true, yaw: 0, pitch: 0, avatar: { pose() {} }, invalidate() {},
      campus: { ground: () => 0, roofAt: () => 0 },
    });
    sim.toggleFlyover();
    const flight = sim.flyover;
    const advance = () => sim.updateFlyover(1 / fps, 0, 0, 0, 0);
    flight.pointers.set(7, 1);
    advance();
    assert.ok(flight.height > 95 && flight.height < 95 + 85 / fps);
    for (let i = 1; i < fps; i++) advance();
    const released = flight.height;
    flight.pointers.clear();
    for (let i = 0; i < fps; i++) advance();
    assert.ok(flight.height > released && flight.height < released + 9);
    assert.equal(flight.climbSpeed, 0);
    const resting = flight.height;
    flight.pointers.set(7, -1);
    for (let i = 0; i < fps * 3; i++) advance();
    assert.equal(flight.height, 30);
    assert.equal(flight.climbSpeed, 0);
    sim.zoom(.78);
    sim.clearInput();
    advance();
    assert.equal(flight.height, 30);
    assert.equal(flight.pointers.size, 0);
    return resting;
  }
  assert.ok(Math.abs(fly(30) - fly(60)) < .01);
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
