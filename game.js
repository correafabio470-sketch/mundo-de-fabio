// Configuración
const BLOCK_SIZE = 1;
const CHUNK_SIZE = 16;
const RENDER_DISTANCE = 5;
const GRAVITY = 0.02;
const JUMP_POWER = 0.5;

// Variables globales
let scene, camera, renderer, controls;
let player = {
    position: new THREE.Vector3(0, 50, 0),
    velocity: new THREE.Vector3(0, 0, 0),
    isJumping: false,
    selectedBlock: 1
};

let keys = {};
let blocks = {}; // Almacenar bloques por posición
let chunks = {}; // Almacenar chunks renderizados
let meshes = {}; // Meshes de chunks

const BLOCK_TYPES = {
    0: { name: 'aire', color: 0xffffff },
    1: { name: 'tierra', color: 0x8B7355 },
    2: { name: 'piedra', color: 0x808080 },
    3: { name: 'arena', color: 0xDEB887 },
    4: { name: 'madera', color: 0x654321 }
};

// Inicializar escena
function init() {
    // Escena
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87CEEB);
    scene.fog = new THREE.Fog(0x87CEEB, 200, 400);

    // Cámara
    camera = new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.copy(player.position);

    // Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowShadowMap;
    document.body.appendChild(renderer.domElement);

    // Iluminación
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambientLight);

    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.6);
    directionalLight.position.set(50, 100, 50);
    directionalLight.castShadow = true;
    directionalLight.shadow.camera.left = -200;
    directionalLight.shadow.camera.right = 200;
    directionalLight.shadow.camera.top = 200;
    directionalLight.shadow.camera.bottom = -200;
    directionalLight.shadow.mapSize.width = 2048;
    directionalLight.shadow.mapSize.height = 2048;
    scene.add(directionalLight);

    // Generar terreno inicial
    generateTerrain();

    // Event listeners
    document.addEventListener('keydown', (e) => keys[e.key.toLowerCase()] = true);
    document.addEventListener('keyup', (e) => keys[e.key.toLowerCase()] = false);
    document.addEventListener('mousedown', onMouseDown);
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('wheel', onMouseWheel);
    window.addEventListener('resize', onWindowResize);

    // Pointer lock
    document.addEventListener('click', () => {
        document.body.requestPointerLock();
    });
    document.addEventListener('mousemove', onMouseMove);

    // Iniciar loop
    animate();
}

// Generar terreno
function generateTerrain() {
    const startChunkX = Math.floor(player.position.x / (CHUNK_SIZE * BLOCK_SIZE)) - RENDER_DISTANCE;
    const startChunkZ = Math.floor(player.position.z / (CHUNK_SIZE * BLOCK_SIZE)) - RENDER_DISTANCE;

    for (let cx = startChunkX; cx <= startChunkX + RENDER_DISTANCE * 2; cx++) {
        for (let cz = startChunkZ; cz <= startChunkZ + RENDER_DISTANCE * 2; cz++) {
            generateChunk(cx, cz);
        }
    }
}

// Generar chunk individual
function generateChunk(chunkX, chunkZ) {
    const key = `${chunkX},${chunkZ}`;
    if (chunks[key]) return;

    chunks[key] = true;

    for (let x = 0; x < CHUNK_SIZE; x++) {
        for (let z = 0; z < CHUNK_SIZE; z++) {
            const worldX = chunkX * CHUNK_SIZE + x;
            const worldZ = chunkZ * CHUNK_SIZE + z;

            // Generar altura con ruido Perlin simplificado
            const height = Math.floor(30 + Math.sin(worldX * 0.05) * 10 + Math.cos(worldZ * 0.05) * 10);

            for (let y = 0; y < height; y++) {
                let blockType = 1; // tierra por defecto

                if (y < height - 1) {
                    blockType = 2; // piedra
                } else if (y > height - 3) {
                    blockType = 1; // tierra en la superficie
                }

                if (y === height - 1 && height > 25) {
                    blockType = 3; // arena arriba
                }

                setBlock(worldX, y, worldZ, blockType);
            }

            // Agregar árboles
            if (Math.random() < 0.02 && height > 20) {
                const treeHeight = 5;
                for (let ty = 0; ty < treeHeight; ty++) {
                    setBlock(worldX, height + ty, worldZ, 4); // madera
                }
            }
        }
    }

    updateChunkMesh(chunkX, chunkZ);
}

// Establecer bloque
function setBlock(x, y, z, type) {
    if (y < 0 || y > 255) return;
    const key = `${x},${y},${z}`;
    blocks[key] = type;
}

// Obtener bloque
function getBlock(x, y, z) {
    if (y < 0 || y > 255) return 0;
    const key = `${x},${y},${z}`;
    return blocks[key] || 0;
}

// Actualizar mesh del chunk
function updateChunkMesh(chunkX, chunkZ) {
    const key = `${chunkX},${chunkZ}`;
    
    // Remover mesh anterior si existe
    if (meshes[key]) {
        scene.remove(meshes[key]);
        meshes[key].geometry.dispose();
        meshes[key].material.dispose();
    }

    const geometry = new THREE.BufferGeometry();
    const vertices = [];
    const colors = [];
    const indices = [];
    let vertexIndex = 0;

    for (let x = 0; x < CHUNK_SIZE; x++) {
        for (let z = 0; z < CHUNK_SIZE; z++) {
            for (let y = 0; y < 256; y++) {
                const worldX = chunkX * CHUNK_SIZE + x;
                const worldZ = chunkZ * CHUNK_SIZE + z;
                const blockType = getBlock(worldX, y, worldZ);

                if (blockType === 0) continue;

                // Crear cubo si hay bloques adyacentes vacíos
                const blockColor = BLOCK_TYPES[blockType].color;
                const color = new THREE.Color(blockColor);

                // Verificar caras visibles
                const faces = [
                    { normal: [0, 1, 0], check: [worldX, y + 1, worldZ] },   // arriba
                    { normal: [0, -1, 0], check: [worldX, y - 1, worldZ] },  // abajo
                    { normal: [1, 0, 0], check: [worldX + 1, y, worldZ] },   // derecha
                    { normal: [-1, 0, 0], check: [worldX - 1, y, worldZ] },  // izquierda
                    { normal: [0, 0, 1], check: [worldX, y, worldZ + 1] },   // frente
                    { normal: [0, 0, -1], check: [worldX, y, worldZ - 1] }   // atrás
                ];

                for (let face of faces) {
                    if (getBlock(face.check[0], face.check[1], face.check[2]) === 0) {
                        addBlockFace(
                            vertices, colors, indices, 
                            worldX, y, worldZ, face, color, vertexIndex
                        );
                        vertexIndex += 4;
                    }
                }
            }
        }
    }

    if (vertices.length === 0) return;

    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(vertices), 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(colors), 3));
    geometry.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));

    const material = new THREE.MeshLambertMaterial({ 
        vertexColors: true,
        side: THREE.DoubleSide
    });
    
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);
    meshes[key] = mesh;
}

// Agregar cara del bloque
function addBlockFace(vertices, colors, indices, x, y, z, face, color, vertexIndex) {
    const size = BLOCK_SIZE;
    const positions = [
        [0, 0, 0], [size, 0, 0], [size, size, 0], [0, size, 0]
    ];

    // Rotar posiciones según la cara
    let rotatedPos = positions;
    if (Math.abs(face.normal[0]) === 1) { // Caras X
        rotatedPos = positions.map(p => [p[2], p[1], p[0]]);
        if (face.normal[0] === 1) rotatedPos = rotatedPos.map(p => [size - p[0], p[1], p[2]]);
    } else if (Math.abs(face.normal[2]) === 1) { // Caras Z
        if (face.normal[2] === -1) rotatedPos = rotatedPos.map(p => [size - p[0], p[1], p[2]]);
    } else { // Caras Y
        rotatedPos = positions.map(p => [p[0], p[2], p[1]]);
        if (face.normal[1] === -1) rotatedPos = rotatedPos.map(p => [p[0], size - p[1], p[2]]);
    }

    for (let pos of rotatedPos) {
        vertices.push(x + pos[0], y + pos[1], z + pos[2]);
        colors.push(color.r, color.g, color.b);
    }

    indices.push(vertexIndex, vertexIndex + 1, vertexIndex + 2);
    indices.push(vertexIndex, vertexIndex + 2, vertexIndex + 3);
}

// Control del ratón
let yaw = 0, pitch = 0;

function onMouseMove(e) {
    if (document.pointerLockElement) {
        yaw -= e.movementX * 0.005;
        pitch -= e.movementY * 0.005;
        pitch = Math.max(-Math.PI / 2, Math.min(Math.PI / 2, pitch));
    }
}

// Click del ratón
function onMouseDown(e) {
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(0, 0), camera);

    const meshArray = Object.values(meshes);
    const intersects = raycaster.intersectObjects(meshArray);

    if (intersects.length > 0) {
        const point = intersects[0].point;
        const normal = intersects[0].face.normal.clone();
        normal.transformDirection(intersects[0].object.matrixWorld);

        if (e.button === 0) { // Click izquierdo - destruir
            const blockPos = new THREE.Vector3(
                Math.round(point.x - normal.x * 0.5),
                Math.round(point.y - normal.y * 0.5),
                Math.round(point.z - normal.z * 0.5)
            );
            setBlock(blockPos.x, blockPos.y, blockPos.z, 0);
            updateChunks(blockPos);
        } else if (e.button === 2) { // Click derecho - colocar
            const blockPos = new THREE.Vector3(
                Math.round(point.x + normal.x * 0.5),
                Math.round(point.y + normal.y * 0.5),
                Math.round(point.z + normal.z * 0.5)
            );
            setBlock(blockPos.x, blockPos.y, blockPos.z, player.selectedBlock);
            updateChunks(blockPos);
        }
    }
}

// Cambiar bloque con rueda
function onMouseWheel(e) {
    e.preventDefault();
    if (e.deltaY < 0) {
        player.selectedBlock = player.selectedBlock === 4 ? 1 : player.selectedBlock + 1;
    } else {
        player.selectedBlock = player.selectedBlock === 1 ? 4 : player.selectedBlock - 1;
    }
}

// Actualizar chunks afectados
function updateChunks(pos) {
    const chunks = [];
    for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
            const cx = Math.floor(pos.x / CHUNK_SIZE);
            const cz = Math.floor(pos.z / CHUNK_SIZE);
            chunks.push([cx + dx, cz + dz]);
        }
    }
    chunks.forEach(c => updateChunkMesh(c[0], c[1]));
}

// Movimiento del jugador
function updatePlayer() {
    const moveSpeed = 0.5;
    const forward = new THREE.Vector3(
        Math.sin(yaw),
        0,
        Math.cos(yaw)
    );
    const right = new THREE.Vector3(
        Math.cos(yaw),
        0,
        -Math.sin(yaw)
    );

    if (keys['w']) player.velocity.add(forward.multiplyScalar(moveSpeed));
    if (keys['s']) player.velocity.add(forward.multiplyScalar(-moveSpeed));
    if (keys['d']) player.velocity.add(right.multiplyScalar(moveSpeed));
    if (keys['a']) player.velocity.add(right.multiplyScalar(-moveSpeed));

    // Gravedad
    player.velocity.y -= GRAVITY;

    // Colisiones simplificadas
    const blockBelow = getBlock(
        Math.floor(player.position.x),
        Math.floor(player.position.y - 1.7),
        Math.floor(player.position.z)
    );

    if (blockBelow !== 0 && player.velocity.y < 0) {
        player.velocity.y = 0;
        player.isJumping = false;

        if (keys[' '] && !player.isJumping) {
            player.velocity.y = JUMP_POWER;
            player.isJumping = true;
        }
    }

    player.position.add(player.velocity);

    // Limitar caída
    if (player.position.y < -100) {
        player.position.set(0, 100, 0);
        player.velocity.set(0, 0, 0);
    }

    // Actualizar cámara
    camera.position.copy(player.position);
    camera.position.y += 1.6;

    camera.rotation.order = 'YXZ';
    camera.rotation.y = yaw;
    camera.rotation.x = pitch;
}

// Resize
function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

// HUD
let frameCount = 0;
let lastTime = Date.now();

function updateHUD() {
    frameCount++;
    const now = Date.now();
    
    if (now - lastTime >= 1000) {
        document.getElementById('fps').textContent = `FPS: ${frameCount}`;
        frameCount = 0;
        lastTime = now;
    }

    const coords = document.getElementById('coords');
    coords.textContent = `Pos: ${player.position.x.toFixed(1)}, ${player.position.y.toFixed(1)}, ${player.position.z.toFixed(1)}`;
}

// Loop principal
function animate() {
    requestAnimationFrame(animate);

    updatePlayer();
    updateHUD();

    // Cargar/descargar chunks
    const playerChunkX = Math.floor(player.position.x / (CHUNK_SIZE * BLOCK_SIZE));
    const playerChunkZ = Math.floor(player.position.z / (CHUNK_SIZE * BLOCK_SIZE));

    for (let cx = playerChunkX - RENDER_DISTANCE; cx <= playerChunkX + RENDER_DISTANCE; cx++) {
        for (let cz = playerChunkZ - RENDER_DISTANCE; cz <= playerChunkZ + RENDER_DISTANCE; cz++) {
            const key = `${cx},${cz}`;
            if (!chunks[key]) {
                generateChunk(cx, cz);
            }
        }
    }

    renderer.render(scene, camera);
}

// Iniciar
init();
