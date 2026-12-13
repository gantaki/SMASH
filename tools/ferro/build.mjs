// Inline Three, loader and the GLB to allow opening the viewer from file://.
import {build} from '../../apps/client/node_modules/vite/dist/node/index.js';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
const here=path=>fileURLToPath(new URL(path,import.meta.url));
const result=await build({configFile:false,publicDir:false,
  resolve:{alias:{'three/addons':here('../../apps/client/node_modules/three/examples/jsm'),
    'three':here('../../apps/client/node_modules/three/build/three.module.js')}},
  build:{lib:{entry:here('preview.js'),formats:['iife'],name:'FerroLab'},write:false,minify:true}
});
const js=result[0].output[0].code;
const base64=readFileSync(process.argv[3]||here('../../art-source/characters/ferro/build/ferro.glb')).toString('base64');
const license=readFileSync(here('../../apps/client/node_modules/three/LICENSE'),'utf8');
const html=readFileSync(here('index.html'),'utf8').replace('/*entry*/',()=> '/* Three.js\n'+license+'*/\n'+js.replace('__FERRO__',base64).replaceAll('</script','<\\/script'));
writeFileSync(process.argv[2]||'Ferro.html',html);
