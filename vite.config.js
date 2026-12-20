import { defineConfig } from 'vite';

export default defineConfig({
  // GitHub Pages 서브경로(https://<id>.github.io/<repo>/) 및 로컬 모두 호환되도록 상대 경로 사용
  base: './',
  build: {
    outDir: 'dist',
    chunkSizeWarningLimit: 900
  }
});
