import crypto from 'node:crypto'
import { promises as fs } from 'node:fs'
import path from 'node:path'
import { build as viteBuild, defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const PRECACHE_EXTENSIONS = new Set(['.css', '.ico', '.js', '.json', '.png', '.svg', '.woff2'])
const PRECACHE_MAX_BYTES = 2 * 1024 * 1024

function resolveOutDir(config) {
  const outDir = config.build.outDir || 'dist'
  return path.isAbsolute(outDir) ? outDir : path.resolve(config.root, outDir)
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KiB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MiB`
}

function toUrlPath(filePath) {
  return filePath.split(path.sep).join('/')
}

async function listFiles(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  const files = []

  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules') continue
      files.push(...await listFiles(fullPath))
    } else if (entry.isFile()) {
      files.push(fullPath)
    }
  }

  return files
}

async function createPrecacheManifest(outDir) {
  const files = await listFiles(outDir)
  const manifestEntries = []
  const warnings = []
  let size = 0

  for (const filePath of files) {
    const relativePath = toUrlPath(path.relative(outDir, filePath))
    if (relativePath === 'sw.js') continue
    if (relativePath !== 'index.html' && !PRECACHE_EXTENSIONS.has(path.extname(relativePath))) continue

    const file = await fs.readFile(filePath)
    if (file.byteLength > PRECACHE_MAX_BYTES) {
      warnings.push(`${relativePath} is ${formatBytes(file.byteLength)} and will not be precached.`)
      continue
    }

    manifestEntries.push({
      url: relativePath,
      revision: crypto.createHash('md5').update(file).digest('hex'),
    })
    size += file.byteLength
  }

  manifestEntries.sort((a, b) => a.url.localeCompare(b.url))
  return { count: manifestEntries.length, manifestEntries, size, warnings }
}

function zenteroPwa() {
  let config

  return {
    name: 'zentero-pwa',
    apply: 'build',
    configResolved(resolvedConfig) {
      config = resolvedConfig
    },
    async closeBundle() {
      if (config.build.ssr) return

      const outDir = resolveOutDir(config)
      const swSrc = path.resolve(config.root, 'src/sw.js')
      const swDest = path.resolve(outDir, 'sw.js')

      await viteBuild({
        root: config.root,
        base: config.base,
        mode: config.mode,
        publicDir: false,
        configFile: false,
        define: {
          ...config.define,
          'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'production'),
        },
        build: {
          minify: config.build.minify,
          sourcemap: false,
          outDir,
          emptyOutDir: false,
          lib: {
            entry: swSrc,
            name: 'app',
            formats: ['iife'],
          },
          rollupOptions: {
            output: {
              entryFileNames: 'sw.js',
            },
          },
        },
      })

      const { count, manifestEntries, size, warnings } = await createPrecacheManifest(outDir)

      const swFile = await fs.readFile(swDest, 'utf8')
      const injectionPoint = 'self.__WB_MANIFEST'
      if (!swFile.includes(injectionPoint)) {
        throw new Error(`Service worker precache injection point not found: ${injectionPoint}`)
      }

      await fs.writeFile(swDest, swFile.replace(injectionPoint, JSON.stringify(manifestEntries)), 'utf8')

      for (const warning of warnings) {
        this.warn(warning)
      }
      this.info(`PWA precache manifest: ${count} files, ${formatBytes(size)}`)
    },
  }
}

export default defineConfig(({ command, mode }) => {
  // A literal fallback lets Vite discard pilot-only font assets before PWA precaching.
  const env = loadEnv(mode, process.cwd(), ['VITE_APPEARANCE_PILOT', 'VITE_PROFILE_PILOT', 'VITE_WORKSPACE_PILOT', 'VITE_DELIVERY_PILOT', 'VITE_TEAM_PILOT', 'VITE_TAGS_PILOT', 'VITE_TRASH_PILOT', 'VITE_TASK_DETAIL_PILOT', 'VITE_PLAN_PILOT', 'VITE_REVIEW_PILOT', 'VITE_DASHBOARD_PILOT', 'VITE_TASKS_PILOT', 'VITE_PROJECTS_PILOT', 'VITE_QUICK_PILOT', 'VITE_NOTES_PILOT'])
  // Etapa 9 · skupina 1: nastavení účtu (Vzhled, Profil, Doručování, Tým) je v buildu
  // zapnuté. Nouzové vypnutí: ve Vercelu VITE_<SKUPINA>_PILOT=false a nové nasazení.
  // Etapa 9 · skupina 2 (Prostor, Štítky, Koš) a etapa 5 · detail úkolu jsou v buildu zapnuté
  // od 19. 12. 2026 (stejné nouzové vypnutí).
  // Etapa 6 (Plán, Týdenní revize, Přehled) je zapnutá od 19. 12. 2026 po migraci 20261219180000.
  // Úkoly, Projekty (etapa 5), Rychlý seznam a Poznámky (etapa 4) jsou zapnuté od 19. 12. 2026.
  const on = (value) => JSON.stringify(value ?? 'true')
  return {
    define: command === 'build' ? {
      'import.meta.env.VITE_TRASH_PILOT': on(env.VITE_TRASH_PILOT),
      'import.meta.env.VITE_TAGS_PILOT': on(env.VITE_TAGS_PILOT),
      'import.meta.env.VITE_TEAM_PILOT': on(env.VITE_TEAM_PILOT),
      'import.meta.env.VITE_DELIVERY_PILOT': on(env.VITE_DELIVERY_PILOT),
      'import.meta.env.VITE_WORKSPACE_PILOT': on(env.VITE_WORKSPACE_PILOT),
      'import.meta.env.VITE_PROFILE_PILOT': on(env.VITE_PROFILE_PILOT),
      'import.meta.env.VITE_APPEARANCE_PILOT': on(env.VITE_APPEARANCE_PILOT),
      'import.meta.env.VITE_TASK_DETAIL_PILOT': on(env.VITE_TASK_DETAIL_PILOT),
      'import.meta.env.VITE_PLAN_PILOT': on(env.VITE_PLAN_PILOT),
      'import.meta.env.VITE_REVIEW_PILOT': on(env.VITE_REVIEW_PILOT),
      'import.meta.env.VITE_DASHBOARD_PILOT': on(env.VITE_DASHBOARD_PILOT),
      'import.meta.env.VITE_TASKS_PILOT': on(env.VITE_TASKS_PILOT),
      'import.meta.env.VITE_PROJECTS_PILOT': on(env.VITE_PROJECTS_PILOT),
      'import.meta.env.VITE_QUICK_PILOT': on(env.VITE_QUICK_PILOT),
      'import.meta.env.VITE_NOTES_PILOT': on(env.VITE_NOTES_PILOT),
    } : {},
    plugins: [
      react(),
      zenteroPwa(),
    ],
  }
})
