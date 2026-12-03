// All distances in the ground shader are metres in the campus coordinate system.
export const pavingFunctions = `
float stoneHash(vec2 id){
  vec3 p=fract(vec3(id.xyx)*.1031);
  p+=dot(p,p.yzx+33.33);
  return fract((p.x+p.y)*p.z);
}
float thinJoint(float distanceToJoint,float width,float footprint){
  float coverage=1.-smoothstep(width*.45-footprint*.45,width+footprint*.55,distanceToJoint);
  return coverage*min(1.,2.*width/max(footprint,.0001));
}
vec3 brickPaving(vec2 p,float grain,float footprint){
  vec2 brick=vec2(.233,.110);
  vec2 uv=p/brick;
  uv.x+=.5*mod(floor(uv.y),2.);
  vec2 id=floor(uv),edge=(.5-abs(fract(uv)-.5))*brick;
  float joint=thinJoint(min(edge.x,edge.y),.0055,footprint);
  vec3 clay=mix(vec3(.215,.082,.049),vec3(.399,.195,.108),stoneHash(id));
  float resolve=1.-smoothstep(.033,.13,footprint);
  return mix(vec3(.307,.137,.077),mix(clay,vec3(.30,.255,.197),joint),resolve)*(1.+grain*.50);
}
vec3 sidewalkFinish(vec2 p,vec2 world,float border,float grit,float footprint){
  // Concrete control joints span full panels. Soldier courses frame walks in
  // Academic Plaza and the historic Corps quadrangles.
  vec2 slab=abs(fract(p/vec2(2.5,2.12)+.5)-.5)*vec2(2.5,2.12);
  float joint=thinJoint(min(slab.x,slab.y),.013,footprint);
  vec3 stone=vec3(.438,.410,.356)*(1.+grit*.43);
  stone*=.985+.032*stoneHash(floor(p/vec2(2.5,2.12)+.5));
  float pitch=min(slab.x,slab.y);
  float bevel=(1.-smoothstep(.014,.033,pitch))*(1.-joint)*(1.-smoothstep(.018,.065,footprint));
  vec2 panel=floor(p/vec2(2.5,2.12)+.5);
  vec2 rake=stoneHash(panel+3.)>.5 ? p.xy : p.yx;
  float brush=sin(rake.y*360.+2.6*sin(rake.x*2.4)+grit*4.)*(1.-smoothstep(.004,.015,footprint));
  stone*=1.-joint*.39+bevel*.17+brush*.036;
  float plaza=1.-smoothstep(83.,97.,length((world-vec2(73.,-221.))*vec2(.87,1.02)));
  float corps=1.-smoothstep(98.,115.,length((world-vec2(565.,-43.))*vec2(.9,1.04)));
  float edge=(1.-smoothstep(.35,.44,border))*max(plaza,corps);
  return mix(stone,brickPaving(p,grit,footprint),edge);
}
vec3 streetFinish(vec2 world,vec2 p,float border,float fine,float broad,float footprint){
  // Salt-and-pepper aggregate, joint sealant, and the lighter cast-concrete
  // drainage apron all use world-space scales and continue through junctions.
  vec3 road=vec3(.083,.091,.095)*(1.+fine*.86+broad*.23);
  float chips=smoothstep(.12,.31,fine)*(1.-smoothstep(.018,.09,footprint));
  road+=vec3(.047,.044,.035)*chips;
  float wave=.21*sin(p.y*.27)+.067*sin(p.y*1.33);
  float crack=abs(fract((p.x+wave)/11.7+.5)-.5)*11.7;
  float sealant=thinJoint(crack,.014,footprint)*smoothstep(.20,.62,stoneHash(floor((p+vec2(0.,3.))/vec2(11.7,13.))));
  road*=1.-.37*sealant;
  float gutter=(1.-smoothstep(.42,.56,border));
  float seam=1.-smoothstep(.025,.063,abs(border-.49));
  vec3 concrete=vec3(.266,.257,.225)*(1.+fine*.51+broad*.21);
  return mix(road,concrete,gutter)*(1.-.26*seam);
}
`;
