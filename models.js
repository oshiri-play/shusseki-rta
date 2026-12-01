/* Original low-poly lecture hall. Each rigid object is one vertex-coloured mesh,
   so separate glasses, fingers and shirt buttons do not add draw calls. */
window.buildLectureModels = function buildLectureModels(THREE, scene) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const buckets = new Map();
  const palette = new Map();
  const cache = new Map();
  const transform = new THREE.Object3D();
  const point = new THREE.Vector3();
  const normal = new THREE.Vector3();
  const normalMatrix = new THREE.Matrix3();

  function joint(parent, name, x = 0, y = 0, z = 0) {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(x, y, z);
    if (parent) parent.add(group);
    return group;
  }

  function geometry(key, create) {
    if (!cache.has(key)) {
      const source = create();
      const shape = source.index ? source.toNonIndexed() : source;
      if (!shape.attributes.normal) shape.computeVertexNormals();
      cache.set(key, shape);
      if (shape !== source) source.dispose();
    }
    return cache.get(key);
  }

  function add(group, shape, colour, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    if (!buckets.has(group)) buckets.set(group, { positions: [], normals: [], colours: [] });
    const batch = buckets.get(group);
    if (!palette.has(colour)) palette.set(colour, new THREE.Color(colour));
    const paint = palette.get(colour);
    transform.position.set(x, y, z);
    transform.scale.set(w, h, d);
    transform.rotation.set(rx, ry, rz);
    transform.updateMatrix();
    normalMatrix.getNormalMatrix(transform.matrix);
    const positions = shape.attributes.position;
    const normals = shape.attributes.normal;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i).applyMatrix4(transform.matrix);
      normal.fromBufferAttribute(normals, i).applyNormalMatrix(normalMatrix);
      batch.positions.push(point.x, point.y, point.z);
      batch.normals.push(normal.x, normal.y, normal.z);
      batch.colours.push(paint.r, paint.g, paint.b);
    }
  }

  const unitBox = geometry("box", () => new THREE.BoxGeometry());
  const oval = geometry("oval", () => new THREE.SphereGeometry(1, 12, 8));
  const smallOval = geometry("small oval", () => new THREE.SphereGeometry(1, 9, 6));
  function box(group, colour, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    add(group, unitBox, colour, x, y, z, w, h, d, rx, ry, rz);
  }
  function ball(group, colour, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    add(group, Math.max(w, h, d) < .11 ? smallOval : oval, colour, x, y, z, w, h, d, rx, ry, rz);
  }

  // A rounded rectangle in XY, extruded along Z. The outer dimensions include the bevel.
  function panel(group, colour, x, y, z, w, h, d, radius, rx = 0, ry = 0, rz = 0) {
    const shape = geometry(["panel", w, h, d, radius].join("/"), () => {
      const outline = new THREE.Shape();
      const a = w / 2, b = h / 2;
      const r = Math.min(radius, a, b);
      outline.moveTo(-a + r, -b);
      outline.lineTo(a - r, -b);
      outline.quadraticCurveTo(a, -b, a, -b + r);
      outline.lineTo(a, b - r);
      outline.quadraticCurveTo(a, b, a - r, b);
      outline.lineTo(-a + r, b);
      outline.quadraticCurveTo(-a, b, -a, b - r);
      outline.lineTo(-a, -b + r);
      outline.quadraticCurveTo(-a, -b, -a + r, -b);
      const rim = Math.min(.012, d * .18, radius * .24);
      const result = new THREE.ExtrudeGeometry(outline, {
        depth: d - rim * 2, bevelEnabled: true, bevelSize: rim,
        bevelThickness: rim, bevelSegments: 1, curveSegments: 3
      });
      return result.translate(0, 0, -d / 2 + rim);
    });
    add(group, shape, colour, x, y, z, 1, 1, 1, rx, ry, rz);
  }

  function rod(group, colour, start, end, radiusA, radiusB = radiusA, sides = 8) {
    const delta = new THREE.Vector3(...end).sub(new THREE.Vector3(...start));
    const length = delta.length();
    const shape = geometry(["rod", radiusA, radiusB, sides].join("/"), () =>
      new THREE.CylinderGeometry(radiusB, radiusA, 1, sides));
    const axis = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    const rotation = new THREE.Euler().setFromQuaternion(axis);
    add(group, shape, colour, (start[0] + end[0]) / 2, (start[1] + end[1]) / 2,
      (start[2] + end[2]) / 2, 1, length, 1, rotation.x, rotation.y, rotation.z);
  }

  // Layered elliptical cross-sections allow shaped cheeks, hair, waist and shoulders.
  // Each ring is [y, x radius, z radius, x offset, z offset].
  function loft(group, colour, rings, sides = 12) {
    const vertices = [];
    function vertex(r, i) {
      const angle = i / sides * Math.PI * 2 + Math.PI / sides;
      return [(r[3] || 0) + Math.sin(angle) * r[1], r[0], (r[4] || 0) + Math.cos(angle) * r[2]];
    }
    for (let j = 1; j < rings.length; j++) {
      const low = rings[j - 1], high = rings[j];
      for (let i = 0; i < sides; i++) {
        const a = vertex(low, i), b = vertex(low, i + 1);
        const c = vertex(high, i), d = vertex(high, i + 1);
        vertices.push(...a, ...b, ...c, ...c, ...b, ...d);
      }
    }
    for (let i = 1; i < sides - 1; i++) {
      vertices.push(...vertex(rings[0], 0), ...vertex(rings[0], i + 1), ...vertex(rings[0], i));
      const top = rings[rings.length - 1];
      vertices.push(...vertex(top, 0), ...vertex(top, i), ...vertex(top, i + 1));
    }
    raw(group, colour, vertices);
  }

  function raw(group, colour, vertices) {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.Float32BufferAttribute(vertices, 3));
    shape.computeVertexNormals();
    add(group, shape, colour, 0, 0, 0, 1, 1, 1);
    shape.dispose();
  }
  function triangle(group, colour, a, b, c) {
    raw(group, colour, [...a, ...b, ...c, ...c, ...b, ...a]);
  }

  const room = joint(scene, "Lecture hall architecture");
  const furniture = joint(scene, "Lecture room furniture");
  const maple = "#d9d9d1", edge = "#919993", steel = "#596368";
  const cream = "#e1e1d9", peach = "#c6cac4";
  const wallZ = -.56;
  box(room, "#a9aaa6", 0, -.115, 4.5, 12.1, .22, 11);
  box(room, cream, 0, 2.35, wallZ, 12, 4.7, .16);
  box(room, "#dedfd9", 5.95, 2.35, 4.4, .16, 4.7, 10);
  box(room, "#e6e8e4", -5.95, 2.35, 4.4, .16, 4.7, 10);
  box(room, "#e0e2de", 0, 4.7, 4.4, 12.1, .14, 10.1);
  for (let x = -6; x <= 6; x += 1.2) {
    box(room, "#b7bbb6", x, 4.618, 4.4, .022, .015, 10);
    box(room, "#959c97", x, -.001, 4.4, .012, .014, 10);
  }
  for (let z = 0; z < 10; z += 1.2) {
    box(room, "#9ba19b", 0, -.001, z, 12, .014, .013);
    box(room, "#bfc1bc", 0, 4.62, z, 12, .015, .022);
  }
  for (const x of [-3.45, .1, 3.5]) {
    for (const z of [.9, 3.6, 6.4]) {
      box(room, "#b1b7b4", x, 4.585, z, 1.84, .09, .38);
      box(room, "#f8faf6", x, 4.53, z, 1.69, .03, .29);
    }
  }
  // Painted acoustic wall, skirting, and a two-panel sliding chalkboard.
  box(room, "#717a77", 0, .075, -.41, 11.9, .15, .085);
  for (let x = -5.25; x < 6; x += 1.5) box(room, "#c8cac3", x, 2.36, -.468, .011, 4.4, .02);
  box(room, "#a3aaa7", .04, 2.52, -.36, 6.92, 1.72, .10);
  for (const x of [-1.66, 1.74]) box(room, "#36564d", x, 2.52, -.293, 3.35, 1.60, .05);
  box(room, "#afb4b0", .04, 1.67, -.24, 6.94, .045, .22);
  box(room, "#dfdcd2", 2.16, 1.70, -.19, .12, .025, .032);
  box(room, "#76745f", 2.44, 1.72, -.19, .20, .06, .085);
  const boardFace = new THREE.Mesh(new THREE.PlaneGeometry(2.78, 1.23), new THREE.MeshBasicMaterial());
  boardFace.position.set(1.78, 2.52, -.259);
  room.add(boardFace);
  // Front corner glazing; the panes show layered treetops and sunlit buildings.
  box(room, "#81998e", -4.71, 2.75, -.35, 1.94, 2.64, .12);
  box(room, "#b9dce0", -4.71, 2.75, -.27, 1.82, 2.51, .035);
  for (const [x, h, tint] of [[-5.39, .85, "#b6c9c4"], [-5.0, .6, "#c3d2c9"], [-4.56, 1.02, "#a5bec1"], [-4.14,.66,"#c0c9bc"]]) {
    box(room, tint, x, 1.52 + h / 2, -.239, .37, h, .025);
    box(room, "#e3e7d9", x, 1.52 + h, -.218, .4, .035, .018);
  }
  for (let i = 0; i < 7; i++) {
    ball(room, ["#7b9a83", "#91ad8f", "#a3b593"][i % 3], -5.47 + .244 * i, 1.7 + Math.sin(i) * .06, -.19, .28, .29, .07);
  }
  for (const x of [-5.65, -4.73, -3.77]) box(room, "#c9d0cd", x, 2.75, -.09, .068, 2.65, .15);
  for (const y of [1.46, 2.64, 4.03]) box(room, "#d7dcd9", -4.71, y, -.09, 1.97, .072, .15);
  box(room, "#c9cfca", -4.71, 1.405, -.04, 2.06, .10, .28);
  for (const z of [1.6, 4.2, 6.8]) {
    box(room, "#83a0a0", -5.82, 2.65, z, .12, 2.28, 2.28);
    box(room, "#c6e2da", -5.74, 2.65, z, .04, 2.14, 2.14);
    for (const dy of [-1.1, .02, 1.1]) box(room, "#d7dcd8", -5.67, 2.65 + dy, z, .13, .07, 2.31);
    box(room, "#c6cbc9", -5.67, 2.65, z, .13, 2.3, .065);
    box(room, peach, -5.66, 1.47, z, .34, .10, 2.45);
  }
  // Classroom door with a narrow safety-glass window and a lever handle.
  box(room, "#909792", 4.12, 1.36, -.22, 1.73, 2.72, .17);
  box(room, "#b0b5ae", 4.12, 1.30, -.105, 1.56, 2.56, .08);
  box(room, "#3c5055", 3.81, 1.75, -.051, .40, 1.17, .035);
  box(room, "#8aa69f", 3.81, 1.78, -.022, .33, 1.04, .028);
  box(room, "#c0c7ac", 3.81, 1.96, -.002, .32, .46, .014);
  box(room, "#5a5a55", 4.67, 1.06, -.033, .105, .28, .043);
  rod(room, "#d0c5a6", [4.68, 1.12, .037], [4.47, 1.12, .037], .031);
  for (let i = 0; i < 4; i++) box(room, "#777f79", 3.96, .29 + i * .07, -.041, .64, .023, .012);
  // Analogue clock, including all twelve ticks and the minute hand.
  rod(room, "#554e4c", [2.26, 3.67, -.43], [2.26, 3.67, -.27], .337, .337, 32);
  rod(room, "#f1f2eb", [2.26, 3.67, -.26], [2.26, 3.67, -.24], .307, .307, 32);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    box(room, "#676967", 2.26 + Math.sin(a) * .258, 3.67 + Math.cos(a) * .258,
      -.219, i % 3 === 0 ? .022 : .013, i % 3 === 0 ? .05 : .026, .014, 0, 0, -a);
  }
  rod(room, "#47525c", [2.26, 3.67, -.197], [2.15, 3.79, -.197], .012);
  rod(room, "#905c43", [2.26, 3.67, -.187], [2.42, 3.79, -.187], .011);
  for (const x of [-3.61, .64]) {
    panel(room, "#434747", x, 3.56, -.22, .26, .45, .19, .032);
    for (let i = 0; i < 6; i++) box(room, "#252d31", x, 3.43 + .048 * i, -.105, .19, .014, .011);
  }

  const monitorWidth = 3.55, monitorHeight = 1.86;
  const monitorGroup = joint(scene, "Wall-mounted LCD", -1.55, 2.8, 0);
  box(monitorGroup, "#5d605c", 0, -.05, -.32, 1.54, .81, .33);
  panel(monitorGroup, "#272e35", 0, -.02, -.11, 3.68, 2.00, .15, .045);
  panel(monitorGroup, "#101c26", 0, -.003, -.028, 3.59, 1.91, .042, .026);
  box(monitorGroup, "#5c6468", 0, -.997, -.019, 3.53, .017, .028);
  ball(monitorGroup, "#8fddb1", 1.53, -.969, .002, .016, .008, .006);
  const monitorFace = new THREE.Mesh(new THREE.PlaneGeometry(monitorWidth, monitorHeight),
    new THREE.MeshBasicMaterial({ color: 0x263344 }));
  monitorGroup.add(monitorFace);

  // Aisles and desks. A low eye line sees the bevels, steel feet and chair backs.
  function studentDesk(x, z, width, chair) {
    box(furniture, edge, x, .723, z, width, .075, .75);
    box(furniture, maple, x, .766, z, width, .038, .75);
    box(furniture, "#75807c", x, .60, z - .25, width - .12, .15, .06);
    for (const sign of [-1, 1]) {
      const legX = x + sign * (width / 2 - .13);
      for (const offset of [-.26, .26]) box(furniture, steel, legX, .38, z + offset, .052, .67, .053);
      box(furniture, "#585e60", legX, .06, z, .083, .07, .66);
    }
    if (!chair) return;
    for (const offset of [-width * .34, 0, width * .34]) {
      const chairX = x + offset;
      const cz = z + .63;
      box(furniture, "#404b50", chairX, .46, cz, .56, .063, .47);
      box(furniture, "#4a5559", chairX, .74, cz + .21, .57, .28, .046, -.09);
      for (const sign of [-1, 1]) {
        rod(furniture, steel, [chairX + sign * .20, .04, cz + .17], [chairX + sign * .20, .86, cz + .22], .025);
        rod(furniture, steel, [chairX + sign * .20, .04, cz - .18], [chairX + sign * .20, .46, cz - .13], .025);
      }
    }
  }
  for (const z of [2.55, 3.96, 5.37, 6.78, 8.19]) {
    studentDesk(-2.68, z, 4.18, true);
    studentDesk(2.68, z, 4.18, true);
  }
  // A notebook on the player's desk, with handwritten rulings and a pencil.
  box(furniture, "#73574c", -.89, .798, 3.96, .43, .028, .54, 0, -.12);
  box(furniture, "#eeeee7", -.89, .817, 3.96, .415, .014, .525, 0, -.12);
  for (let i = 0; i < 6; i++) box(furniture, "#b7b9a9", -.89 - i * .004, .826, 3.90 + i * .063, .33, .004, .006, 0, -.12);
  rod(furniture, "#b57b35", [-.58, .808, 3.91], [-.52, .808, 4.32], .013, .013, 6);

  const desk = joint(scene, "Professor's lectern", 1.25, 0, 1.12);
  box(desk, "#57615d", 0, .065, .03, 1.46, .13, .69);
  box(desk, "#aaafa7", 0, .55, .025, 1.39, .88, .60);
  box(desk, "#c1c4bd", 0, .56, .339, 1.30, .74, .035);
  box(desk, "#a3a8a1", 0, .55, .367, 1.20, .65, .016);
  for (let i = 0; i < 5; i++) box(desk, "#535b59", .35, .42 + i * .035, .39, .24, .009, .016);
  box(desk, "#767b75", 0, .97, 0, 1.59, .086, .80);
  box(desk, "#b3a68d", 0, 1.029, 0, 1.66, .063, .84);
  box(desk, "#cfbfa2", 0, 1.058, 0, 1.60, .012, .79);
  // AV controls and a stack of handouts.
  box(desk, "#454f53", .46, .90, .345, .26, .084, .055);
  for (let i = 0; i < 3; i++) ball(desk, i === 2 ? "#b3ddb5" : "#798c89", .39 + i * .07, .90, .377, .017, .013, .011);
  box(desk, "#a55141", .49, 1.082, .02, .32, .038, .42, 0, .1);
  box(desk, "#f2e7c9", .49, 1.107, .02, .30, .021, .405, 0, .1);
  box(desk, "#fff1cc", .50, 1.122, .03, .31, .009, .40, 0, .18);
  const laptop = joint(desk, "Laptop", -.486, 1.069, .015);
  box(laptop, "#57616b", 0, .014, 0, .45, .028, .33);
  box(laptop, "#2d3844", 0, .033, -.025, .38, .009, .18);
  box(laptop, "#778187", 0, .035, .112, .14, .009, .062);
  const lid = joint(laptop, "Laptop lid", 0, .027, .145);
  lid.rotation.x = .23;
  panel(lid, "#445462", 0, .145, 0, .46, .291, .029, .014);
  box(lid, "#758997", 0, .15, -.018, .407, .236, .010);
  box(lid, "#a4aba7", .126,.048,.023,.103,.037,.007);

  const professor = joint(scene, "Professor", 1.25, 0, .65);
  const torso = joint(professor, "Torso", 0, 1.01, 0);
  const head = joint(torso, "Head", 0, .705, .02);
  const skin = "#dfb39b", skinLight = "#e4bba2", skinShadow = "#bb9382";
  const tweed = "#515e65", lapel = "#627079", wool = "#98aab3";
  const ivory = "#e1e7e8", hair = "#797c79", hairShadow = "#555958", glasses = "#505653";
  head.scale.set(.84, .92, .88);
  for (const sign of [-1, 1]) {
    rod(professor, "#48505a", [sign * .12, .12, -.02], [sign * .13, 1.07, -.01], .109, .157);
    ball(professor, "#514342", sign * .125, .09, .08, .114, .076, .197);
  }
  loft(torso, tweed, [
    [-.06,.276,.177], [.18,.292,.189], [.48,.347,.196], [.575,.335,.166],
    [.632,.199,.123]
  ]);
  // A pale shirt inside the V of a charcoal jacket.
  triangle(torso, wool, [-.119,.628,.137], [.119,.628,.137], [0,.327,.220]);
  for (const sign of [-1, 1]) {
    triangle(torso, lapel, [sign * .144,.623,.143], [sign * .198,.522,.165], [sign * .012,.32,.223]);
    triangle(torso, lapel, [sign * .144,.623,.143], [sign * .012,.32,.223], [sign * .106,.603,.157]);
  }
  for (const y of [.13, .248]) ball(torso, "#394448", .012, y, .201, .012, .012, .006);
  box(torso, "#47545c", .237, .31, .145, .115, .022, .032, 0, .29, .08);
  rod(torso, "#405568", [.229,.33,.146], [.229,.394,.14], .012);
  rod(torso, "#ddb77c", [.245,.33,.145], [.242,.379,.142], .008);
  rod(torso, skinShadow, [0,.572,.02], [0,.76,.025], .115, .128);
  for (const sign of [-1, 1]) {
    triangle(torso, ivory, [sign * .113,.642,.105], [sign * .019,.592,.16], [sign * .085,.548,.177]);
  }

  loft(head, skin, [
    [-.023,.085,.078,0,.025],[.025,.162,.135,0,.043],[.102,.234,.177,0,.044],
    [.211,.286,.223,0,.025],[.33,.303,.234],[.433,.288,.223],
    [.53,.23,.181],[.564,.138,.117]
  ], 16);
  for (const sign of [-1, 1]) {
    ball(head, skinShadow, sign * .294,.243,-.013,.052,.076,.049,0,0,sign * -.16);
    ball(head, skinLight, sign * .302,.252,.001,.048,.066,.047);
    ball(head, "#c18770", sign * .319,.249,.045,.025,.042,.012);
    
  }
  // Short salt-and-pepper hair, parted to one side.
  loft(head, hairShadow, [
    [.355,.286,.221,0,-.019],[.437,.305,.24,0,-.025],[.555,.27,.216,-.014,-.025],
    [.607,.16,.151,-.043,-.023],[.608,.071,.085,-.059,-.019]
  ], 14);
  ball(head, hair, -.10,.491,.111,.19,.06,.09,0,-.16,-.29);
  ball(head, "#858986", -.043,.548,.084,.17,.045,.10,0,-.25,-.22);
  ball(head, "#737976", .151,.490,.073,.151,.075,.143,0,.37,.39);
  for (const sign of [-1, 1]) {
    ball(head, hairShadow, sign * .262,.364,.008,.062,.128,.140,0,0,sign * .16);
    ball(head, hair, sign * .288,.376,-.011,.07,.074,.121,0,0,sign * .38);
    rod(head, hair, [sign * .254,.405,-.042], [sign * .32,.431,-.125], .066, .008, 5);
    rod(head, "#757b79", [sign * .258,.375,-.084], [sign * .316,.353,-.153], .061,.008,5);
  }
  const eyelids = [], brows = [];
  for (const sign of [-1, 1]) {
    const eye = joint(head, "Eye", sign * .133,.307,.227);
    eye.rotation.y = sign * .15;
    eyelids.push(eye);
    ball(eye, "#d8cdc1", 0,0,0,.070,.032,.025);
    ball(eye, "#534d43", -.004,-.001,.031,.029,.030,.012);
    ball(eye, "#302c29", -.004,-.001,.041,.020,.024,.008);
    ball(eye, "#f9faf8", -.012,.009,.046,.006,.006,.003);
    const brow = joint(head, "Eyebrow", sign * .137,.392,.218);
    brows.push(brow);
    ball(brow, "#66646a", 0,0,0,.091,.025,.027,0,0,sign * .18);
    ball(brow, "#787d79", 0,.006,.009,.075,.009,.014,0,0,sign * .18);
    // Eight pieces make an octagonal horn-rim; open frames keep the pupils bright.
    const cx = sign * .139, cy = .306;
    const corners = [[-.083,-.065],[.071,-.065],[.101,-.038],[.106,.039],
      [.080,.069],[-.070,.071],[-.103,.047],[-.106,-.036]];
    const ring = corners.map(([dx,dy]) => [cx + dx, cy + dy, .271 - Math.abs(cx + dx) * .125]);
    for (let i = 0; i < ring.length; i++) rod(head, glasses, ring[i], ring[(i + 1) % ring.length], .007, .007, 6);
    rod(head, glasses, [sign * .234,.325,.234], [sign * .303,.286,.002], .007,.007,6);
  }
  rod(head, glasses, [-.047,.322,.263], [.046,.322,.263], .007);
  ball(head, skinLight, 0,.261,.257,.047,.073,.054);
  ball(head, "#d7ab96", 0,.226,.293,.051,.035,.046);
  for (const sign of [-1, 1]) {
    ball(head, "#aa715e", sign * .030,.210,.323,.015,.007,.008);

  }
  const mouth = joint(head, "Speaking mouth", 0,.133,.224);
  ball(mouth, "#6c3636", 0,0,0,.069,.018,.016);
  ball(mouth, "#f9dfc3", 0,.009,.010,.054,.006,.008);
  ball(mouth, "#d78379", 0,-.009,.009,.038,.005,.008);
  ball(head, "#d9af98", 0,.062,.184,.075,.031,.023);

  function makeArm(sign) {
    const arm = joint(torso, "Upper arm", sign * .293,.549,.015);
    const elbow = [sign * .088,-.268,.074];
    ball(arm, tweed, sign * .016,-.055,0,.099,.116,.101,0,0,sign * .12);
    rod(arm, tweed, [sign * .025,-.053,0], elbow,.101,.085,10);
    ball(arm, "#4d5b60", ...elbow,.086,.086,.09);
    const forearm = joint(arm, "Forearm", ...elbow);
    rod(forearm, tweed, [0,0,0], [sign * -.067,-.13,.175],.085,.066,10);
    rod(forearm, ivory, [sign * -.060,-.119,.161], [sign * -.074,-.15,.194],.067,.061,10);
    ball(forearm, skinLight, sign * -.092,-.156,.228,.077,.059,.091,0,sign * -.26);
    for (let i = 0; i < 4; i++) {
      ball(forearm, skin, sign * (-.153 + i * .034),-.162,.283 - Math.abs(i - 1.5) * .012,
        .019,.025,.047,-.12);
    }
    ball(forearm, skinLight, sign * -.161,-.137,.225,.033,.035,.057);
    return [arm,forearm];
  }
  const [leftArm,leftForearm] = makeArm(1);
  const [rightArm,rightForearm] = makeArm(-1);

  // Player's two-handed grip. The central glass surface remains clear for HTML keys.
  const phoneRig = joint(null, "Player's hands and phone");
  const phone = joint(phoneRig, "Phone");
  panel(phone, "#384450", 0,0,0,.77,1.27,.088,.075);
  panel(phone, "#181e29", 0,0,.037,.747,1.243,.030,.062);
  panel(phone, "#2b3645", 0,0,.051,.700,1.158,.007,.045);
  panel(phone, "#121b22", 0,.601,.052,.111,.012,.007,.005);
  ball(phone, "#304c58", .103,.602,.053,.014,.014,.006);
  box(phone, "#798287", -.390,.209,-.001,.011,.156,.029);
  box(phone, "#798287", .390,.119,-.001,.011,.111,.029);
  const phoneFace = new THREE.Mesh(new THREE.PlaneGeometry(.687, 1.12),
    new THREE.MeshBasicMaterial({ color: 0x263741 }));
  phoneFace.position.set(0,-.004,.057);
  phone.add(phoneFace);
  const wrists = [];
  for (const sign of [-1, 1]) {
    const hand = joint(phoneRig, "Player wrist");
    wrists.push(hand);
    const wrist = [sign * .536,-.55,-.028];
    const sleeveEnd = [sign * .79,-.82,-.13];
    rod(hand, "#405769", [sign * 1.69,-1.75,-.41], sleeveEnd,.273,.173,11);
    rod(hand, "#3c5266", sleeveEnd, [sign * .638,-.68,-.076],.176,.137,11);
    rod(hand, "#526d7b", [sign * .673,-.703,-.092],[sign * .606,-.642,-.067],.151,.138,12);
    rod(hand, "#304453", [sign * .621,-.655,-.068],[sign * .596,-.631,-.061],.136,.132,12);
    rod(hand, "#c49a82", [sign * .616,-.663,-.077],wrist,.119,.117,10);
    ball(hand, "#cfa78e", sign * .507,-.41,-.038,.157,.245,.107,0,sign * .20,-sign * .22);
    ball(hand, "#c69e88", sign * .490,-.265,-.072,.115,.173,.086);
    for (let i = 0; i < 4; i++) {
      const y = -.377 + i * .122;
      const reach = .07 - Math.abs(i - 1.8) * .012;
      rod(hand, "#d3ab94", [sign * .497,y - .047,-.073],[sign * .442,y,.005],.054,.051,9);
      ball(hand, "#dcb69f", sign * .428,y,.008,.060,.052,.059,0,sign * -.4);
      rod(hand, "#cfa98e", [sign * .444,y,.014],[sign * (.412 - reach * .43),y + .002,.047],
        .052,.039,9);
      ball(hand, "#dcb59c", sign * (.409 - reach * .39),y,.050,.037,.039,.034);
    }
    // The broad thumb pad sits just outside the keypad, laid over the near bezel.
    rod(hand, "#caa087", [sign * .533,-.45,.020],[sign * .464,-.31,.105],.090,.064,10);
    rod(hand, "#d6ae96", [sign * .465,-.315,.104],[sign * .380,-.209,.113],.067,.051,10);
    ball(hand, "#dcb59b", sign * .377,-.204,.112,.055,.071,.050,0,0,-sign * .59);
    ball(hand, "#e4c5af", sign * .372,-.191,.147,.030,.036,.011,0,0,-sign * .60);
  }

  for (const [group, batch] of buckets) {
    const shape = new THREE.BufferGeometry();
    shape.setAttribute("position", new THREE.Float32BufferAttribute(batch.positions, 3));
    shape.setAttribute("normal", new THREE.Float32BufferAttribute(batch.normals, 3));
    shape.setAttribute("color", new THREE.Float32BufferAttribute(batch.colours, 3));
    shape.computeBoundingSphere();
    const mesh = new THREE.Mesh(shape, material);
    mesh.name = group.name + " geometry";
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  for (const shape of cache.values()) shape.dispose();

  return {
    professor, torso, head, mouth, eyelids, brows, leftArm, rightArm, leftForearm, rightForearm,
    phoneRig, phone, phoneFace, wrists, monitorGroup, monitorFace, monitorWidth, monitorHeight,
    boardFace, laptop, desk, room, furniture
  };
};
