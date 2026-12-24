(function (root) {
  "use strict";

  const TRANSITION = 0.65;
  const NEAR = 0.06;
  const WALK_SPEED = 1.7;
  const RUN_SPEED = 2.9;
  const RADIUS = 0.28;
  const ANCHOR_Y = 1.05;
  const CAM_MARGIN = 0.08;
  const TURN_SPEED = 2.4;
  const TURN_ANIM_SPEED = 0.9;
  const COLLIDER_SKIP = ["pilot", "hud", "canopy", "hull", "wing", "engine", "nose", "spine", "fins", "gun", "muzzle", "exhaust"];
  const COLLIDER_SOLID = ["floor", "wall", "cockpit", "chair", "living", "habitat", "cargo", "airlock", "gate", "bulkhead"];

  function nameMatches(name, list) {
    const lower = String(name || "").toLowerCase();
    if (!lower) return false;
    for (let i = 0; i < list.length; i++) {
      if (lower.indexOf(list[i]) >= 0) return true;
    }
    return false;
  }

  function buildColliders(T, model, floorY) {
    const boxes = [];
    if (!model || typeof model.traverse !== "function") return boxes;
    if (typeof model.updateMatrixWorld === "function") model.updateMatrixWorld(true);
    const toLocal = new T.Matrix4();
    if (model.matrixWorld) toLocal.copy(model.matrixWorld).invert();
    const rel = new T.Matrix4();
    const bandMin = floorY + 0.25;
    const bandMax = floorY + 1.85;
    function visit(o, inheritedSolid) {
      if (!o) return;
      const name = o.name || "";
      if (nameMatches(name, COLLIDER_SKIP)) return;
      const solid = inheritedSolid || nameMatches(name, COLLIDER_SOLID);
      if (o.isMesh && o.geometry) {
        if (!solid) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        const bb = o.geometry.boundingBox;
        if (!bb) return;
        rel.multiplyMatrices(toLocal, o.matrixWorld);
        const box = bb.clone().applyMatrix4(rel);
        if (box.max.y > bandMin && box.min.y < bandMax) {
          boxes.push({
            minX: box.min.x, maxX: box.max.x,
            minY: box.min.y, maxY: box.max.y,
            minZ: box.min.z, maxZ: box.max.z,
          });
        }
        return;
      }
      const children = o.children || [];
      for (let i = 0; i < children.length; i++) visit(children[i], solid);
    }
    visit(model, false);
    return boxes;
  }

  function raySlab(origin, delta, box, margin, range) {
    const oa = [origin.x, origin.y, origin.z];
    const da = [delta.x, delta.y, delta.z];
    const lo = [box.minX - margin, box.minY - margin, box.minZ - margin];
    const hi = [box.maxX + margin, box.maxY + margin, box.maxZ + margin];
    let tmin = range[0];
    let tmax = range[1];
    for (let i = 0; i < 3; i++) {
      if (Math.abs(da[i]) < 1e-9) {
        if (oa[i] < lo[i] || oa[i] > hi[i]) return false;
        continue;
      }
      const inv = 1 / da[i];
      let t1 = (lo[i] - oa[i]) * inv;
      let t2 = (hi[i] - oa[i]) * inv;
      if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
      if (t1 > tmin) tmin = t1;
      if (t2 < tmax) tmax = t2;
      if (tmin > tmax) return false;
    }
    range[0] = tmin;
    range[1] = tmax;
    return true;
  }

  function create(group, cfg) {
    const T = root.THREE;
    const PersCtor = root.Pers || (root.GJ && typeof root.GJ.get === "function" ? root.GJ.get("Pers") : null);
    if (!T || !group || !cfg || !PersCtor || typeof PersCtor.createModel !== "function") return null;

    const unit = PersCtor.createModel({});
    const pilotRoot = new T.Group();
    pilotRoot.name = "Ship_pilot";
    pilotRoot.add(unit.root);

    const seat = cfg.seat;
    const stand = cfg.stand;
    const floorY = cfg.floorY;
    const sills = cfg.sills || [];
    const colliders = buildColliders(T, group, floorY);
    group.add(pilotRoot);

    const standY = floorY - 0.005;
    const seatPos = new T.Vector3(0, seat.hipY - 0.93, seat.z);
    const seatYaw = seat.yaw || 0;
    const standYaw = stand.yaw || 0;
    const chestRecline = seat.chest || 0;
    const headAbs = seat.head != null ? seat.head : -0.06;
    const eyeOffY = 1.67 * Math.cos(chestRecline) + 0.13 * Math.sin(chestRecline);
    const eyeOffZ = 1.67 * Math.sin(chestRecline) - 0.13 * Math.cos(chestRecline);

    const rt = {
      seated: true,
      k: 1,
      flying: false,
      pos: new T.Vector3(stand.x, 0, stand.z),
      yaw: standYaw,
      keys: new Set(),
      animSpeed: 0,
      boom: 1,
    };
    const vPos = new T.Vector3();
    const vAnchor = new T.Vector3();
    const vPrevAnchor = new T.Vector3();
    const vRayDelta = new T.Vector3();
    const camOff = new T.Vector3(
      cfg.standCam.position[0] - stand.x,
      cfg.standCam.position[1] - (standY + ANCHOR_Y),
      cfg.standCam.position[2] - stand.z
    );
    const tgtOff = new T.Vector3(
      cfg.standCam.target[0] - stand.x,
      cfg.standCam.target[1] - (standY + ANCHOR_Y),
      cfg.standCam.target[2] - stand.z
    );
    const rayRange = [0, 1];
    const camYMin = floorY + 0.15;
    const camYMax = floorY + 2.45;

    const mix = function (a, b, t) { return a + (b - a) * t; };
    const smooth = function (t) { return t * t * (3 - 2 * t); };

    function walkY(z) {
      let y = standY;
      for (let i = 0; i < sills.length; i++) {
        const s = sills[i];
        const q = Math.abs(z - s.z) / s.half;
        if (q < 1) y += s.rise * (1 - smooth(q));
      }
      return y;
    }

    function clampCamPos(v) {
      if (v.y < camYMin) v.y = camYMin;
      else if (v.y > camYMax) v.y = camYMax;
      return v;
    }

    function anchorAt(x, z, out) {
      out.set(x, walkY(z) + ANCHOR_Y, z);
      return out;
    }

    function anchorAtCurrent(out) {
      return anchorAt(rt.pos.x, rt.pos.z, out);
    }

    function syncAnchor() {
      anchorAt(rt.pos.x, rt.pos.z, vPrevAnchor);
    }

    function followAnchor(camPos, target) {
      anchorAt(rt.pos.x, rt.pos.z, vAnchor);
      const dx = vAnchor.x - vPrevAnchor.x;
      const dy = vAnchor.y - vPrevAnchor.y;
      const dz = vAnchor.z - vPrevAnchor.z;
      if (dx !== 0 || dy !== 0 || dz !== 0) {
        camPos.x += dx;
        camPos.y += dy;
        camPos.z += dz;
        if (target) {
          target.x += dx;
          target.y += dy;
          target.z += dz;
        }
      }
      clampCamPos(camPos);
      vPrevAnchor.copy(vAnchor);
    }

    function clipStandCamera(dt, wanted, out) {
      const stepDt = Math.min(Math.max(dt || 0, 0), 0.05);
      clampCamPos(wanted);
      anchorAt(rt.pos.x, rt.pos.z, vAnchor);
      vRayDelta.copy(wanted).sub(vAnchor);
      let t = 1;
      for (let i = 0; i < colliders.length; i++) {
        rayRange[0] = 0;
        rayRange[1] = 1;
        if (raySlab(vAnchor, vRayDelta, colliders[i], CAM_MARGIN, rayRange)) {
          if (rayRange[0] < t) t = rayRange[0];
        }
      }
      if (t < rt.boom) rt.boom = t;
      else {
        rt.boom += (t - rt.boom) * Math.min(1, stepDt * 8);
        if (Math.abs(t - rt.boom) < 0.002) rt.boom = t;
      }
      if (rt.boom >= 0.9995) {
        rt.boom = 1;
        out.copy(wanted);
      } else {
        out.copy(vAnchor).addScaledVector(vRayDelta, rt.boom);
      }
      return out;
    }

    function resetBoom() {
      rt.boom = 1;
    }

    function applySeatPose(k) {
      if (k <= 0) return;
      const p = unit.parts;
      const knee = -seat.hip + seat.shin;
      const foot = -seat.shin;
      p.legL.rotation.x = mix(p.legL.rotation.x, seat.hip, k);
      p.legR.rotation.x = mix(p.legR.rotation.x, seat.hip, k);
      p.legL.rotation.z = mix(p.legL.rotation.z, -0.06, k);
      p.legR.rotation.z = mix(p.legR.rotation.z, 0.06, k);
      p.kneeL.rotation.x = mix(p.kneeL.rotation.x, knee, k);
      p.kneeR.rotation.x = mix(p.kneeR.rotation.x, knee, k);
      p.footL.rotation.x = mix(p.footL.rotation.x, foot, k);
      p.footR.rotation.x = mix(p.footR.rotation.x, foot, k);
      p.armL.rotation.x = mix(p.armL.rotation.x, seat.arm, k);
      p.armR.rotation.x = mix(p.armR.rotation.x, seat.arm, k);
      p.armL.rotation.z = mix(p.armL.rotation.z, -0.12 - seat.armOut, k);
      p.armR.rotation.z = mix(p.armR.rotation.z, 0.12 + seat.armOut, k);
      p.elbowL.rotation.x = mix(p.elbowL.rotation.x, seat.elbow, k);
      p.elbowR.rotation.x = mix(p.elbowR.rotation.x, seat.elbow, k);
      p.chest.rotation.x = mix(p.chest.rotation.x, seat.chest, k);
      p.head.rotation.x = mix(p.head.rotation.x, headAbs - seat.chest, k);
    }

    function resolveShipCollision(pos, radius) {
      for (let pass = 0; pass < 3; pass++) {
        for (let i = 0; i < colliders.length; i++) {
          const b = colliders[i];
          const cx = Math.max(b.minX, Math.min(pos.x, b.maxX));
          const cz = Math.max(b.minZ, Math.min(pos.z, b.maxZ));
          const dx = pos.x - cx;
          const dz = pos.z - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 >= radius * radius) continue;
          if (d2 > 1e-10) {
            const d = Math.sqrt(d2);
            const push = radius - d;
            pos.x += (dx / d) * push;
            pos.z += (dz / d) * push;
          } else {
            const left = pos.x - b.minX;
            const right = b.maxX - pos.x;
            const back = pos.z - b.minZ;
            const front = b.maxZ - pos.z;
            const px = Math.min(left, right);
            const pz = Math.min(back, front);
            if (px <= pz) pos.x += left < right ? -(left + radius) : (right + radius);
            else pos.z += back < front ? -(back + radius) : (front + radius);
          }
        }
      }
    }

    function stepWalk(dt) {
      const k = rt.keys;
      let ax = 0, turn = 0;
      if (k.has("KeyW") || k.has("ArrowUp")) ax += 1;
      if (k.has("KeyS") || k.has("ArrowDown")) ax -= 1;
      if (k.has("KeyD") || k.has("ArrowRight")) turn += 1;
      if (k.has("KeyA") || k.has("ArrowLeft")) turn -= 1;
      const running = k.has("ShiftLeft") || k.has("ShiftRight");
      if (turn !== 0) rt.yaw -= turn * TURN_SPEED * dt;
      let moveSpeed = 0;
      if (ax !== 0) {
        moveSpeed = running ? RUN_SPEED : WALK_SPEED;
        const sy = Math.sin(rt.yaw), cy = Math.cos(rt.yaw);
        rt.pos.x += -sy * ax * moveSpeed * dt;
        rt.pos.z += -cy * ax * moveSpeed * dt;
        resolveShipCollision(rt.pos, RADIUS);
      }
      rt.animSpeed = ax !== 0 ? ax * moveSpeed : (turn !== 0 ? TURN_ANIM_SPEED : 0);
    }

    function applyPoseAndPlace(dt, time) {
      const k = smooth(rt.k);
      unit.update(dt, time || 0, rt.animSpeed);
      applySeatPose(k);
      vPos.set(rt.pos.x, walkY(rt.pos.z), rt.pos.z);
      vPos.lerp(seatPos, k);
      vPos.y += Math.sin(Math.PI * rt.k) * 0.05;
      pilotRoot.position.copy(vPos);
      pilotRoot.rotation.set(0, mix(rt.yaw, seatYaw, k), 0);
    }

    function seatedEye(out) {
      const c = Math.cos(seatYaw), s = Math.sin(seatYaw);
      out.set(seatPos.x + eyeOffZ * s, seatPos.y + eyeOffY, seatPos.z + eyeOffZ * c);
      return out;
    }

    function seatedDir(out) {
      const cp = Math.cos(headAbs), sp = Math.sin(headAbs);
      out.set(-Math.sin(seatYaw) * cp, sp, -Math.cos(seatYaw) * cp);
      return out;
    }

    function standCamPose(outPos, outTarget) {
      anchorAt(rt.pos.x, rt.pos.z, vAnchor);
      outPos.copy(vAnchor).add(camOff);
      if (outTarget) outTarget.copy(vAnchor).add(tgtOff);
      return outPos;
    }

    function update(dt, time) {
      const stepDt = Math.min(Math.max(dt || 0, 0), 0.05);
      const target = rt.seated ? 1 : 0;
      if (rt.k < target) rt.k = Math.min(target, rt.k + stepDt / TRANSITION);
      else if (rt.k > target) rt.k = Math.max(target, rt.k - stepDt / TRANSITION);
      if (!rt.seated && !rt.flying) stepWalk(stepDt);
      else if (rt.flying) rt.animSpeed = 0;
      applyPoseAndPlace(stepDt, time);
      if (rt.flying && rt.k === target) rt.flying = false;
    }

    function toggle() {
      if (rt.flying) return rt.seated;
      rt.seated = !rt.seated;
      rt.flying = true;
      rt.animSpeed = 0;
      rt.keys.clear();
      return rt.seated;
    }

    function enter() {
      rt.seated = true;
      rt.k = 1;
      rt.flying = false;
      rt.pos.set(stand.x, 0, stand.z);
      rt.yaw = standYaw;
      rt.animSpeed = 0;
      rt.boom = 1;
      rt.keys.clear();
      if (typeof unit.reset === "function") unit.reset();
      applyPoseAndPlace(0, 0);
      syncAnchor();
    }

    function leave() {
      rt.keys.clear();
      rt.animSpeed = 0;
      rt.flying = false;
    }

    function keyDown(code) {
      rt.keys.add(code);
    }

    function keyUp(code) {
      rt.keys.delete(code);
    }

    function clearKeys() {
      rt.keys.clear();
    }

    function state() {
      return {
        seated: rt.seated,
        progress: rt.k,
        flying: rt.flying,
        x: rt.pos.x,
        z: rt.pos.z,
        yaw: rt.yaw,
        floor: walkY(rt.pos.z),
        boom: rt.boom,
        colliders: colliders.length,
      };
    }

    function refreshColliders() {
      const fresh = buildColliders(T, group, floorY);
      colliders.length = 0;
      for (let i = 0; i < fresh.length; i++) colliders.push(fresh[i]);
      return colliders.length;
    }

    function setSelfVisible(visible) {
      pilotRoot.visible = !!visible;
    }

    function dispose() {
      rt.keys.clear();
      if (typeof unit.dispose === "function") unit.dispose();
      if (pilotRoot.parent) pilotRoot.parent.remove(pilotRoot);
    }

    const api = {
      kind: "pilot",
      cfg: cfg,
      colliders: colliders,
      unit: unit,
      pilotRoot: pilotRoot,
      isSeated: function () { return rt.seated; },
      isFlying: function () { return rt.flying; },
      progress: function () { return rt.k; },
      blendProgress: function () { return rt.seated ? rt.k : 1 - rt.k; },
      toggle: toggle,
      enter: enter,
      leave: leave,
      update: update,
      keyDown: keyDown,
      keyUp: keyUp,
      clearKeys: clearKeys,
      state: state,
      refreshColliders: refreshColliders,
      walkY: walkY,
      clampCamPos: clampCamPos,
      anchorAt: anchorAt,
      anchorAtCurrent: anchorAtCurrent,
      syncAnchor: syncAnchor,
      followAnchor: followAnchor,
      clipStandCamera: clipStandCamera,
      resetBoom: resetBoom,
      setSelfVisible: setSelfVisible,
      seatedEye: seatedEye,
      seatedDir: seatedDir,
      standCamPose: standCamPose,
      dispose: dispose,
    };

    syncAnchor();
    applyPoseAndPlace(0, 0);
    return api;
  }

  const ShipPilot = {
    TRANSITION: TRANSITION,
    NEAR: NEAR,
    WALK_SPEED: WALK_SPEED,
    RUN_SPEED: RUN_SPEED,
    RADIUS: RADIUS,
    ANCHOR_Y: ANCHOR_Y,
    CAM_MARGIN: CAM_MARGIN,
    TURN_SPEED: TURN_SPEED,
    TURN_ANIM_SPEED: TURN_ANIM_SPEED,
    create: create,
    buildColliders: function (model, floorY) {
      return root.THREE ? buildColliders(root.THREE, model, floorY) : [];
    },
  };

  if (root.GJ && typeof root.GJ.export === "function") {
    root.GJ.export("ShipPilot", ShipPilot);
  } else {
    root.ShipPilot = ShipPilot;
  }
})(typeof window !== "undefined" ? window : globalThis);
