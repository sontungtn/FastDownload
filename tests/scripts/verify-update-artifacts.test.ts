import { createHash } from 'node:crypto'
import { mkdtemp, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { verifyUpdateArtifacts } from '../../scripts/verify-update-artifacts.mjs'

const tempDirs: string[] = []

afterEach(async () => {
  const { rm } = await import('node:fs/promises')
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true }))
  )
})

describe('verifyUpdateArtifacts', () => {
  it('accepts a matching manifest and referenced Windows installer', async () => {
    const fixture = await createFixture()

    await expect(
      verifyUpdateArtifacts({ directory: fixture, version: '2.0.0' })
    ).resolves.toEqual({
      manifests: ['latest.yml'],
      assets: ['FastDownload-Setup-2.0.0.exe'],
    })
  })

  it('rejects a beta manifest in a stable release', async () => {
    const fixture = await createFixture()
    await writeFile(
      path.join(fixture, 'beta.yml'),
      manifest(
        [
          {
            name: 'FastDownload-Setup-2.0.0.exe',
            content: Buffer.from('Windows x64 installer'),
          },
        ],
        'FastDownload-Setup-2.0.0.exe'
      )
    )

    await expect(
      verifyUpdateArtifacts({ directory: fixture, version: '2.0.0' })
    ).rejects.toThrow('Unexpected update manifests for stable: beta.yml')
  })

  it('requires x64 then arm64 installers in a complete stable feed', async () => {
    const fixture = await makeTempDir()
    const x64 = Buffer.from('Windows x64 installer')
    const arm64 = Buffer.from('Windows arm64 installer')
    const x64Name = 'FastDownload-Setup-2.0.0.exe'
    const arm64Name = 'FastDownload-Setup-2.0.0-arm64.exe'
    await writeFile(path.join(fixture, x64Name), x64)
    await writeFile(path.join(fixture, arm64Name), arm64)
    const complete = manifest(
      [
        { name: x64Name, content: x64 },
        { name: arm64Name, content: arm64 },
      ],
      x64Name
    )
    await writeFile(path.join(fixture, 'latest.yml'), complete)

    await expect(
      verifyUpdateArtifacts({
        directory: fixture,
        version: '2.0.0',
        requireAll: true,
      })
    ).resolves.toEqual({
      manifests: ['latest.yml'],
      assets: [x64Name, arm64Name],
    })

    await writeFile(
      path.join(fixture, 'latest.yml'),
      manifest(
        [
          { name: arm64Name, content: arm64 },
          { name: x64Name, content: x64 },
        ],
        x64Name
      )
    )
    await expect(
      verifyUpdateArtifacts({
        directory: fixture,
        version: '2.0.0',
        requireAll: true,
      })
    ).rejects.toThrow(
      'latest.yml: Windows updates must list x64 then arm64 installers and retain the x64 legacy path'
    )
  })

  it('accepts a complete beta-only channel and rejects stable pollution', async () => {
    const fixture = await makeTempDir()
    const version = '2.1.0-beta.1'
    const asset = Buffer.from('beta Windows installer')
    const name = `FastDownload-Setup-${version}.exe`
    await writeFile(path.join(fixture, name), asset)
    const content = manifest(
      [{ name, content: asset }],
      name,
      undefined,
      version
    )
    await writeFile(path.join(fixture, 'beta.yml'), content)

    await expect(
      verifyUpdateArtifacts({ directory: fixture, version, channel: 'beta' })
    ).resolves.toEqual({
      manifests: ['beta.yml'],
      assets: [name],
    })

    await writeFile(path.join(fixture, 'latest.yml'), content)
    await expect(
      verifyUpdateArtifacts({ directory: fixture, version, channel: 'beta' })
    ).rejects.toThrow('Unexpected update manifests for beta: latest.yml')
  })

  it('rejects macOS and Linux manifests in the Windows-only feed', async () => {
    const fixture = await createFixture()
    await writeFile(path.join(fixture, 'latest-mac.yml'), 'version: 2.0.0\n')

    await expect(
      verifyUpdateArtifacts({ directory: fixture, version: '2.0.0' })
    ).rejects.toThrow('Unexpected update manifests for stable: latest-mac.yml')
  })

  it('rejects malformed prerelease versions outside workflow preflight', async () => {
    await expect(
      verifyUpdateArtifacts({
        directory: '.',
        version: '2.1.0-beta..1',
        channel: 'beta',
      })
    ).rejects.toThrow('release version must be strict SemVer')
  })

  it('rejects a mismatched release version', async () => {
    const fixture = await createFixture()
    await expect(
      verifyUpdateArtifacts({ directory: fixture, version: '2.0.1' })
    ).rejects.toThrow('does not match 2.0.1')
  })

  it('rejects traversal names and missing assets', async () => {
    const fixture = await makeTempDir()
    await writeFile(
      path.join(fixture, 'latest.yml'),
      'version: 2.0.0\nfiles:\n  - url: ../secret\n    sha512: AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==\n    size: 1\npath: ../secret\nsha512: AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==\n'
    )
    await expect(
      verifyUpdateArtifacts({ directory: fixture, version: '2.0.0' })
    ).rejects.toThrow('not a safe name')

    const missing = await makeTempDir()
    await writeFile(
      path.join(missing, 'latest.yml'),
      manifest(
        [{ name: 'missing.exe', content: Buffer.from('missing') }],
        'missing.exe'
      )
    )
    await expect(
      verifyUpdateArtifacts({ directory: missing, version: '2.0.0' })
    ).rejects.toThrow('referenced asset is missing')
  })

  it('rejects size and checksum mismatches', async () => {
    const fixture = await makeTempDir()
    const asset = Buffer.from('asset')
    await writeFile(path.join(fixture, 'FastDownload.exe'), asset)
    await writeFile(
      path.join(fixture, 'latest.yml'),
      manifest(
        [{ name: 'FastDownload.exe', content: asset, size: asset.length + 1 }],
        'FastDownload.exe'
      )
    )
    await expect(
      verifyUpdateArtifacts({ directory: fixture, version: '2.0.0' })
    ).rejects.toThrow('does not match manifest')

    await writeFile(
      path.join(fixture, 'latest.yml'),
      manifest(
        [
          {
            name: 'FastDownload.exe',
            content: Buffer.from('different'),
            size: asset.length,
          },
        ],
        'FastDownload.exe'
      )
    )
    await expect(
      verifyUpdateArtifacts({ directory: fixture, version: '2.0.0' })
    ).rejects.toThrow('sha512 does not match')
  })

  it('rejects legacy metadata that does not select the Windows installer', async () => {
    const fixture = await makeTempDir()
    const exe = Buffer.from('installer')
    const zip = Buffer.from('archive')
    const exeName = 'FastDownload-Setup-2.0.0.exe'
    const zipName = 'FastDownload-2.0.0-win.zip'
    await writeFile(path.join(fixture, exeName), exe)
    await writeFile(path.join(fixture, zipName), zip)
    await writeFile(
      path.join(fixture, 'latest.yml'),
      manifest(
        [
          { name: exeName, content: exe },
          { name: zipName, content: zip },
        ],
        zipName
      )
    )

    await expect(
      verifyUpdateArtifacts({ directory: fixture, version: '2.0.0' })
    ).rejects.toThrow('legacy path must reference a .exe asset')

    await writeFile(
      path.join(fixture, 'latest.yml'),
      manifest(
        [{ name: exeName, content: exe }],
        exeName,
        sha512(Buffer.from('wrong legacy checksum'))
      )
    )
    await expect(
      verifyUpdateArtifacts({ directory: fixture, version: '2.0.0' })
    ).rejects.toThrow('legacy path/sha512 does not match files[]')
  })
})

async function createFixture() {
  const fixture = await makeTempDir()
  const asset = Buffer.from('Windows x64 installer')
  const name = 'FastDownload-Setup-2.0.0.exe'
  await writeFile(path.join(fixture, name), asset)
  await writeFile(
    path.join(fixture, 'latest.yml'),
    manifest([{ name, content: asset }], name)
  )
  return fixture
}

async function makeTempDir() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'motrix-update-assets-'))
  tempDirs.push(dir)
  return dir
}

function manifest(
  assets: Array<{ name: string; content: Buffer; size?: number }>,
  legacyName: string,
  legacySha512?: string,
  version = '2.0.0'
) {
  const legacy = assets.find((asset) => asset.name === legacyName)
  if (!legacy) throw new Error(`Missing legacy fixture ${legacyName}`)
  const files = assets
    .map(
      (asset) =>
        `  - url: ${asset.name}\n` +
        `    sha512: ${sha512(asset.content)}\n` +
        `    size: ${asset.size ?? asset.content.length}\n`
    )
    .join('')
  return (
    `version: ${version}\nfiles:\n${files}` +
    `path: ${legacyName}\n` +
    `sha512: ${legacySha512 ?? sha512(legacy.content)}\n`
  )
}

function sha512(content: Buffer) {
  return createHash('sha512').update(content).digest('base64')
}
