import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
window.THREE = THREE;
window.VargaGLTFLoader = GLTFLoader;
window.VargaMeshoptDecoder = MeshoptDecoder;
