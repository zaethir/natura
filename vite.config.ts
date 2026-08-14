import { defineConfig } from 'vite'
import { editorPlugin } from './vite-editor-plugin.ts'

export default defineConfig({
  base: './',
  plugins: [editorPlugin()],
})
