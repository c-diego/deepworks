import { defineConfig } from 'vite';

// base relativa: o build funciona tanto em usuario.github.io quanto em
// usuario.github.io/repositorio/ sem precisar mudar nada.
export default defineConfig({
  base: './',
  build: {
    target: 'es2020',
    chunkSizeWarningLimit: 900,
  },
});
