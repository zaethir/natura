import { BUILTIN_ASSETS } from './builtinAssets'
import type { WorldAsset, WorldManifest } from './types'

/** Builtins live in code; the manifest only persists imported image assets. */
export function buildAssetIndex(manifest: WorldManifest): Map<string, WorldAsset> {
  const index = new Map<string, WorldAsset>()
  for (const asset of BUILTIN_ASSETS) index.set(asset.id, asset)
  for (const asset of manifest.assets) index.set(asset.id, { ...asset, category: 'imported' })
  return index
}
