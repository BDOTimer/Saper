import * as T from 'three';

// ORPHEUS binary loader. Only accepts the self-contained triangle/skin assets
// produced by our two build scripts. No fetches or plug-in decoders required.
export async function loadGLB(data) {
    const bytes = ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(data);
    const file = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const word = p => file.getUint32(p, true);
    const check = (test, message) => { if (!test) throw new Error('ORPHEUS GLB: ' + message); };
    check(bytes.length >= 20 && word(0) === 0x46546c67 && word(4) === 2, 'expected binary glTF 2');
    check(word(8) === bytes.length, 'truncated file');
    let doc, bin;
    for (let p = 12; p < bytes.length;) {
        const length = word(p), tag = word(p + 4);
        p += 8;
        check(p + length <= bytes.length, 'truncated chunk');
        const chunk = bytes.subarray(p, p + length);
        if (tag === 0x4e4f534a) doc = JSON.parse(new TextDecoder().decode(chunk).replace(/\x00+$/, ''));
        if (tag === 0x004e4942) bin = chunk;
        p += length;
    }
    check(doc && bin && doc.buffers.length === 1 && bin.length >= doc.buffers[0].byteLength, 'embedded data missing');
    function view(i) {
        const spec = doc.bufferViews[i], p = spec.byteOffset || 0;
        check(!spec.buffer && p >= 0 && p + spec.byteLength <= bin.length, 'invalid view ' + i);
        return bin.subarray(p, p + spec.byteLength);
    }
    const components = {5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array};
    const widths = {SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
    const attributes = [];
    function read(i, offset, count, width, Type) {
        const source = view(i), size = Type.BYTES_PER_ELEMENT, row = width * size;
        const stride = doc.bufferViews[i].byteStride || row;
        check(stride >= row && offset >= 0 && offset + (count - 1) * stride + row <= source.length, 'invalid attribute span');
        if (stride === row && (source.byteOffset + offset) % size === 0)
            return new Type(source.buffer, source.byteOffset + offset, count * width);
        const result = new Uint8Array(count * row);
        for (let k = 0, p = offset; k < count; k++, p += stride)
            result.set(source.subarray(p, p + row), k * row);
        return new Type(result.buffer);
    }
    function attribute(i) {
        if (attributes[i]) return attributes[i];
        const a = doc.accessors[i], Type = components[a.componentType], width = widths[a.type];
        check(Type && width && a.count > 0, 'bad accessor ' + i);
        let values = a.bufferView === undefined ? new Type(a.count * width) : read(a.bufferView, a.byteOffset || 0, a.count, width, Type);
        if (a.sparse) {
            const {count, indices:ind, values:val} = a.sparse;
            const indices = read(ind.bufferView, ind.byteOffset || 0, count, 1, components[ind.componentType]);
            const patches = read(val.bufferView, val.byteOffset || 0, count, width, Type);
            values = values.slice();
            for (let k = 0; k < count; k++) values.set(patches.subarray(k * width, (k + 1) * width), indices[k] * width);
        }
        return attributes[i] = new T.BufferAttribute(values, width, !!a.normalized);
    }

    // Decode concurrently. Color inputs are converted from sRGB by Three,
    // whereas occlusion, tangent normals and metal/rough data remain linear.
    const images = await Promise.all((doc.images || []).map(async source => {
        check(source.bufferView !== undefined, 'texture must be embedded');
        const blob = new Blob([view(source.bufferView)], {type:source.mimeType});
        if (typeof createImageBitmap !== 'undefined') {
            try { return await createImageBitmap(blob, {colorSpaceConversion:'none', premultiplyAlpha:'none'}); }
            catch (_) { /* Older browsers can decode the same local blob as an image. */ }
        }
        const image = new Image(), url = URL.createObjectURL(blob);
        try { image.src = url; await image.decode(); return image; }
        finally { URL.revokeObjectURL(url); }
    }));
    const textures = new Map();
    const wrapping = {33071:T.ClampToEdgeWrapping,33648:T.MirroredRepeatWrapping,10497:T.RepeatWrapping};
    const filters = {9728:T.NearestFilter,9729:T.LinearFilter,9984:T.NearestMipmapNearestFilter,
        9985:T.LinearMipmapNearestFilter,9986:T.NearestMipmapLinearFilter,9987:T.LinearMipmapLinearFilter};
    function texture(ref, color = false) {
        const tex = doc.textures[ref.index], sampler = doc.samplers?.[tex.sampler] || {};
        const transform = ref.extensions?.KHR_texture_transform;
        const channel = transform?.texCoord ?? ref.texCoord ?? 0;
        const key = JSON.stringify([tex.source, tex.sampler, channel, color, transform]);
        if (textures.has(key)) return textures.get(key);
        const result = new T.Texture(images[tex.source]);
        result.name = tex.name || doc.images[tex.source].name || '';
        result.wrapS = wrapping[sampler.wrapS] ?? T.RepeatWrapping;
        result.wrapT = wrapping[sampler.wrapT] ?? T.RepeatWrapping;
        result.minFilter = filters[sampler.minFilter] ?? T.LinearMipmapLinearFilter;
        result.magFilter = filters[sampler.magFilter] ?? T.LinearFilter;
        result.channel = channel;
        result.flipY = false;
        result.anisotropy = 4;
        if (color) result.colorSpace = T.SRGBColorSpace;
        if (transform?.offset) result.offset.fromArray(transform.offset);
        if (transform?.scale) result.repeat.fromArray(transform.scale);
        if (transform?.rotation) result.rotation = -transform.rotation;
        result.needsUpdate = true;
        textures.set(key, result);
        return result;
    }
    const materials = new Map();
    function material(i, hasColor) {
        const key = i + '/' + hasColor;
        if (materials.has(key)) return materials.get(key);
        const mat = doc.materials?.[i] || {}, pbr = mat.pbrMetallicRoughness || {};
        const base = pbr.baseColorFactor || [1,1,1,1];
        const m = new T.MeshStandardMaterial();
        m.name = mat.name || '';
        m.color.fromArray(base);
        m.opacity = base[3] ?? 1;
        m.vertexColors = hasColor;
        m.metalness = pbr.metallicFactor ?? 1;
        m.roughness = pbr.roughnessFactor ?? 1;
        if (mat.doubleSided) m.side = T.DoubleSide;
        if (mat.alphaMode === 'MASK') m.alphaTest = mat.alphaCutoff ?? 0.5;
        if (mat.alphaMode === 'BLEND') { m.transparent = true; m.depthWrite = false; }
        if (pbr.baseColorTexture) m.map = texture(pbr.baseColorTexture, true);
        if (pbr.metallicRoughnessTexture) m.roughnessMap = m.metalnessMap = texture(pbr.metallicRoughnessTexture);
        if (mat.normalTexture) {
            m.normalMap = texture(mat.normalTexture);
            m.normalScale.setScalar(mat.normalTexture.scale ?? 1);
        }
        if (mat.occlusionTexture) {
            m.aoMap = texture(mat.occlusionTexture);
            m.aoMapIntensity = mat.occlusionTexture.strength ?? 1;
        }
        if (mat.emissiveFactor) m.emissive.fromArray(mat.emissiveFactor);
        if (mat.emissiveTexture) m.emissiveMap = texture(mat.emissiveTexture, true);
        m.emissiveIntensity = mat.extensions?.KHR_materials_emissive_strength?.emissiveStrength ?? 1;
        m.userData = {...mat.extras};
        materials.set(key, m);
        return m;
    }
    const semantics = {POSITION:'position', NORMAL:'normal', TANGENT:'tangent', TEXCOORD_0:'uv',
        TEXCOORD_1:'uv1', TEXCOORD_2:'uv2', TEXCOORD_3:'uv3', COLOR_0:'color',
        JOINTS_0:'skinIndex', WEIGHTS_0:'skinWeight'};
    const meshes = doc.meshes.map(spec => spec.primitives.map((primitive, k) => {
        check((primitive.mode ?? 4) === 4, 'triangles required');
        const geometry = new T.BufferGeometry();
        geometry.name = (spec.name || 'Surface') + (spec.primitives.length > 1 ? '_' + k : '');
        for (const [semantic,i] of Object.entries(primitive.attributes)) {
            if (semantics[semantic]) geometry.setAttribute(semantics[semantic], attribute(i));
        }
        if (primitive.indices !== undefined) geometry.setIndex(attribute(primitive.indices));
        if (!geometry.attributes.normal) geometry.computeVertexNormals();
        geometry.computeBoundingSphere();
        return {geometry, mat:material(primitive.material, !!geometry.attributes.color)};
    }));
    const joints = new Set((doc.skins || []).flatMap(s => s.joints));
    const bindings = [];
    const nodes = doc.nodes.map((n,i) => {
        const pieces = n.mesh === undefined ? [] : meshes[n.mesh].map(({geometry,mat}) => {
            const skin = n.skin !== undefined;
            const piece = skin ? new T.SkinnedMesh(geometry, mat) : new T.Mesh(geometry, mat);
            piece.name = geometry.name;
            piece.castShadow = piece.receiveShadow = true;
            if (skin) {
                check(geometry.attributes.skinIndex && geometry.attributes.skinWeight, 'unweighted skin ' + i);
                // Budget for fully extended limbs and a collapse across the
                // deck. Also avoids CPU skinning every vertex on first sort.
                piece.boundingSphere = geometry.boundingSphere.clone();
                piece.boundingSphere.radius += 3.5;
                bindings.push([piece, n.skin]);
            }
            return piece;
        });
        const node = joints.has(i) ? new T.Bone() : pieces.length === 1 ? pieces[0] : new T.Group();
        if (pieces.length && node !== pieces[0]) node.add(...pieces);
        node.name = n.name || node.name || 'Node_' + i;
        node.userData = {...n.extras};
        if (n.matrix) new T.Matrix4().fromArray(n.matrix).decompose(node.position,node.quaternion,node.scale);
        else {
            if (n.translation) node.position.fromArray(n.translation);
            if (n.rotation) node.quaternion.fromArray(n.rotation);
            if (n.scale) node.scale.fromArray(n.scale);
        }
        return node;
    });
    doc.nodes.forEach((n,i) => { for (const child of n.children || []) nodes[i].add(nodes[child]); });
    const scenes = doc.scenes.map(spec => {
        const group = new T.Group();
        group.name = spec.name || '';
        group.userData = {...spec.extras};
        for (const i of spec.nodes || []) group.add(nodes[i]);
        group.updateMatrixWorld(true);
        return group;
    });
    const skins = (doc.skins || []).map(spec => {
        const inverse = spec.inverseBindMatrices === undefined ? null : attribute(spec.inverseBindMatrices).array;
        const bones = spec.joints.map(i => nodes[i]);
        const inverses = bones.map((_,i) => inverse ? new T.Matrix4().fromArray(inverse, i * 16) : new T.Matrix4());
        return new T.Skeleton(bones, inverses);
    });
    // glTF evaluates vertices directly in joint space. The mesh node's
    // transform is canceled by Three's attached-mode inverse bind matrix.
    const identity = new T.Matrix4();
    for (const [piece,i] of bindings) piece.bind(skins[i], identity);
    for (const group of scenes) group.updateMatrixWorld(true);
    const animations = (doc.animations || []).map((clip, index) => {
        const tracks = clip.channels.map(({sampler,target}) => {
            const {input,output,interpolation} = clip.samplers[sampler];
            const property = {translation:'position',rotation:'quaternion',scale:'scale'}[target.path];
            check(property && (!interpolation || interpolation === 'LINEAR' || interpolation === 'STEP'), 'unsupported track');
            const Track = target.path === 'rotation' ? T.QuaternionKeyframeTrack : T.VectorKeyframeTrack;
            return new Track(nodes[target.node].name + '.' + property, attribute(input).array,
                attribute(output).array, interpolation === 'STEP' ? T.InterpolateDiscrete : T.InterpolateLinear);
        });
        return new T.AnimationClip(clip.name || 'Clip_' + index, -1, tracks);
    });
    return {scene:scenes[doc.scene ?? 0], scenes, animations, asset:doc.asset, userData:{...doc.extras}};
}

// Keep all immutable geometry, textures and materials shared. Rebind skin
// references after the hierarchy is fully cloned so no joint crosses actors.
export function cloneRig(source) {
    const root = source.clone(true), map = new Map(), skins = new Map();
    function pair(a,b) {
        map.set(a,b);
        for (let i = 0; i < a.children.length; ++i) pair(a.children[i], b.children[i]);
    }
    pair(source, root);
    for (const [a,b] of map) {
        if (!a.isSkinnedMesh) continue;
        const src = a.skeleton;
        if (!skins.has(src)) {
            const bones = src.bones.map(bone => map.get(bone));
            if (bones.includes(undefined)) throw new Error('Clone the entire rig with its joints');
            skins.set(src, new T.Skeleton(bones, src.boneInverses.map(m => m.clone())));
        }
        b.bind(skins.get(src), a.bindMatrix);
    }
    root.updateMatrixWorld(true);
    return root;
}
