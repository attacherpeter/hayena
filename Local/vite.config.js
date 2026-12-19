import {defineConfig} from 'vite'
const proxy={'/api':'http://127.0.0.1:4197'}
export default defineConfig({server:{proxy},preview:{proxy},build:{assetsInlineLimit:0}})


