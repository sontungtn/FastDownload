import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  access,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  unlink,
  writeFile,
} from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { dump, load } from 'js-yaml'
import { afterEach, describe, expect, it } from 'vitest'
import { assembleReleaseArtifacts } from '../../scripts/assemble-release-artifacts.mjs'
import { verifyUpdateArtifacts } from '../../scripts/verify-update-artifacts.mjs'

const VERSION = '2.0.0'
const tempDirs: string[] = []

afterEach(async () => {
  await Promise.all(
    tempDirs.splice(0).map((dir) => rm(dir, { recursive: true }))
  )
})

describe('assembleReleaseArtifacts', () => {
  it('flattens both Windows targets and merges their updater files', async () => {
    const fixture = await createFixture()

    const result = await assembleReleaseArtifacts({
      inputDirectory: fixture.input,
      outputDirectory: fixture.output,
      version: VERSION,
    })

    expect(result.targets).toEqual(['win32-x64', 'win32-arm64'])
    expect(result.manifests.sort()).toEqual(['beta.yml', 'latest.yml'])
    expect((await readdir(fixture.output)).sort()).toEqual(
      [
        'FastDownload-2.0.0-win-arm64.zip',
        'FastDownload-2.0.0-win.zip',
        'FastDownload-Setup-2.0.0-arm64.exe',
        'FastDownload-Setup-2.0.0.exe',
        'beta.yml',
        'latest.yml',
      ].sort()
    )

    for (const manifestName of ['latest.yml', 'beta.yml']) {
      const manifest = load(
        await readFile(path.join(fixture.output, manifestName), 'utf8')
      ) as {
        files: Array<{ url: string; sha512: string }>
        path: string
        sha512: string
      }
      // ZIP archives are downloads only; the updater installs the EXE.
      expect(manifest.files.map((file) => file.url)).toEqual([
        fixture.names.windowsExe,
        fixture.names.windowsArm64Exe,
      ])
      expect(manifest.path).toBe(fixture.names.windowsExe)
      expect(manifest.sha512).toBe(manifest.files[0].sha512)
    }

    await expect(
      verifyUpdateArtifacts({
        directory: fixture.output,
        version: VERSION,
        requireAll: true,
      })
    ).resolves.toMatchObject({ manifests: ['latest.yml', 'beta.yml'] })
    await expect(access(fixture.paths.windowsArm64Exe)).resolves.toBeUndefined()
  })

  it.each(['2.0.0', '2.0.0-beta.52'])(
    'preserves x64 updates while routing Windows ARM64 for %s',
    async (version) => {
      const fixture = await createFixture(version)
      if (version.includes('-beta.')) {
        for (const target of await readdir(fixture.input)) {
          const directory = path.join(fixture.input, target, 'release')
          for (const file of await readdir(directory)) {
            if (file.startsWith('latest'))
              await unlink(path.join(directory, file))
          }
        }
      }
      await assembleReleaseArtifacts({
        inputDirectory: fixture.input,
        outputDirectory: fixture.output,
        version,
      })
      const name = version.includes('-beta.') ? 'beta.yml' : 'latest.yml'
      const manifest = load(
        await readFile(path.join(fixture.output, name), 'utf8')
      ) as {
        path: string
        sha512: string
        files: Array<{ url: string; sha512: string }>
      }
      expect(manifest.files.map((file) => file.url)).toEqual([
        fixture.names.windowsExe,
        fixture.names.windowsArm64Exe,
      ])
      expect(manifest.path).toBe(fixture.names.windowsExe)
      expect(manifest.sha512).toBe(sha512(fixture.contents.windowsExe))
      // Run the installed updater's real selector under both process architectures.
      for (const arch of ['x64', 'arm64']) {
        const result = spawnSync(
          process.execPath,
          [
            '-e',
            `
          Object.defineProperty(process, 'arch', { value: ${JSON.stringify(arch)} });
          const { findFile } = require('electron-updater/out/providers/Provider');
          const files = JSON.parse(process.argv[1]).map(info => ({ info, url: new URL(info.url, 'https://github.com/sontungtn/FastDownload/releases/download/v2.0.0/') }));
          process.stdout.write(findFile(files, 'exe').info.url);
        `,
            JSON.stringify(manifest.files),
          ],
          { encoding: 'utf8' }
        )
        expect(result.status, result.stderr).toBe(0)
        expect(result.stdout).toBe(
          arch === 'arm64'
            ? fixture.names.windowsArm64Exe
            : fixture.names.windowsExe
        )
      }
      await expect(
        verifyUpdateArtifacts({
          directory: fixture.output,
          version,
          requireAll: true,
        })
      ).resolves.toBeDefined()
      // A complete publication must not quietly lose the new architecture.
      manifest.files.pop()
      await writeFile(path.join(fixture.output, name), dump(manifest))
      await expect(
        verifyUpdateArtifacts({
          directory: fixture.output,
          version,
          requireAll: true,
        })
      ).rejects.toThrow('Windows updates must list x64 then arm64')
    }
  )

  it('rejects a missing Windows ARM64 installer', async () => {
    const fixture = await createFixture()
    await unlink(fixture.paths.windowsArm64Exe)
    await expect(
      assembleReleaseArtifacts({
        inputDirectory: fixture.input,
        outputDirectory: fixture.output,
        version: VERSION,
      })
    ).rejects.toThrow('win32-arm64: required release asset')
  })

  it('rejects conflicting duplicate manifest entries', async () => {
    const fixture = await createFixture()
    await writeManifest(
      fixture.paths.windowsManifest,
      VERSION,
      [
        {
          name: fixture.names.windowsExe,
          content: fixture.contents.windowsExe,
        },
        {
          name: fixture.names.windowsExe,
          content: Buffer.from('conflicting Windows x64 installer metadata'),
        },
      ],
      fixture.names.windowsExe
    )

    await expect(
      assembleReleaseArtifacts({
        inputDirectory: fixture.input,
        outputDirectory: fixture.output,
        version: VERSION,
      })
    ).rejects.toThrow(
      `win32-x64/latest.yml: duplicate manifest asset ${fixture.names.windowsExe} has conflicting metadata`
    )
  })

  it('keeps ZIP archives and unknown files out of updater manifests', async () => {
    const fixture = await createFixture()
    await writeManifest(
      fixture.paths.windowsManifest,
      VERSION,
      [
        {
          name: fixture.names.windowsExe,
          content: fixture.contents.windowsExe,
        },
        {
          name: fixture.names.windowsZip,
          content: fixture.contents.windowsZip,
        },
      ],
      fixture.names.windowsExe
    )

    await expect(
      assembleReleaseArtifacts({
        inputDirectory: fixture.input,
        outputDirectory: fixture.output,
        version: VERSION,
      })
    ).rejects.toThrow(
      `win32-x64/latest.yml: files[] contains unexpected asset ${fixture.names.windowsZip}`
    )
  })

  it('publishes beta manifests without creating stable channel metadata', async () => {
    const version = '2.1.0-beta.1'
    const fixture = await createFixture(version)
    for (const target of ['win32-x64', 'win32-arm64']) {
      const directory = path.join(
        fixture.input,
        `release-input-${target}`,
        'release'
      )
      for (const name of await readdir(directory)) {
        if (name.startsWith('latest') && name.endsWith('.yml')) {
          await unlink(path.join(directory, name))
        }
      }
    }

    const result = await assembleReleaseArtifacts({
      inputDirectory: fixture.input,
      outputDirectory: fixture.output,
      version,
      channel: 'beta',
    })

    expect(result.manifests).toEqual(['beta.yml'])
    expect(
      (await readdir(fixture.output)).some((name) => name.startsWith('latest'))
    ).toBe(false)
    await expect(
      verifyUpdateArtifacts({
        directory: fixture.output,
        version,
        channel: 'beta',
        requireAll: true,
      })
    ).resolves.toMatchObject({ manifests: ['beta.yml'] })
  })

  it('rejects malformed prerelease versions outside workflow preflight', async () => {
    await expect(
      assembleReleaseArtifacts({
        inputDirectory: '.',
        outputDirectory: '.',
        version: '2.1.0-beta..1',
        channel: 'beta',
      })
    ).rejects.toThrow('release version must be strict SemVer')
  })

  it('requires every package format for every target', async () => {
    const fixture = await createFixture()
    await unlink(fixture.paths.windowsArm64Zip)

    await expect(
      assembleReleaseArtifacts({
        inputDirectory: fixture.input,
        outputDirectory: fixture.output,
        version: VERSION,
      })
    ).rejects.toThrow(
      'win32-arm64: required release asset FastDownload-2.0.0-win-arm64.zip is missing'
    )
    await expect(access(fixture.output)).rejects.toThrow()
  })

  it('rejects a target manifest with a different version', async () => {
    const fixture = await createFixture()
    await writeManifest(
      fixture.paths.windowsManifest,
      '2.0.1',
      [
        {
          name: fixture.names.windowsExe,
          content: fixture.contents.windowsExe,
        },
      ],
      fixture.names.windowsExe
    )

    await expect(
      assembleReleaseArtifacts({
        inputDirectory: fixture.input,
        outputDirectory: fixture.output,
        version: VERSION,
      })
    ).rejects.toThrow('version 2.0.1 does not match 2.0.0')
  })

  it('rejects update manifests for platforms the release does not ship', async () => {
    const fixture = await createFixture()
    await writeFile(
      path.join(path.dirname(fixture.paths.windowsManifest), 'latest-mac.yml'),
      'version: 2.0.0\n'
    )

    await expect(
      assembleReleaseArtifacts({
        inputDirectory: fixture.input,
        outputDirectory: fixture.output,
        version: VERSION,
      })
    ).rejects.toThrow(
      'win32-x64: unexpected update manifest latest-mac.yml; expected latest.yml, beta.yml'
    )
  })

  it('requires the arm64 marker used by the Windows updater', async () => {
    const fixture = await createFixture()
    const content = Buffer.from('Windows arm64 installer without marker')
    const name = 'FastDownload-Setup-2.0.0-ARM64.exe'
    const directory = path.dirname(fixture.paths.windowsArm64Exe)
    await unlink(fixture.paths.windowsArm64Exe)
    await writeAsset(directory, name, content)
    for (const manifest of ['latest.yml', 'beta.yml']) {
      await writeManifest(
        path.join(directory, manifest),
        VERSION,
        [{ name, content }],
        name
      )
    }

    await expect(
      assembleReleaseArtifacts({
        inputDirectory: fixture.input,
        outputDirectory: fixture.output,
        version: VERSION,
      })
    ).rejects.toThrow(`unexpected release asset ${name}`)
  })

  it('rejects missing and unsafe manifest references', async () => {
    const missing = await createFixture()
    await unlink(missing.paths.windowsExe)
    await expect(
      assembleReleaseArtifacts({
        inputDirectory: missing.input,
        outputDirectory: missing.output,
        version: VERSION,
      })
    ).rejects.toThrow(
      'required release asset FastDownload-Setup-2.0.0.exe is missing'
    )

    const unsafe = await createFixture()
    const checksum = sha512(Buffer.from('unsafe'))
    await writeFile(
      unsafe.paths.windowsManifest,
      dump({
        version: VERSION,
        files: [
          {
            url: '../unsafe.exe',
            sha512: checksum,
            size: 6,
          },
        ],
        path: '../unsafe.exe',
        sha512: checksum,
      })
    )
    await expect(
      assembleReleaseArtifacts({
        inputDirectory: unsafe.input,
        outputDirectory: unsafe.output,
        version: VERSION,
      })
    ).rejects.toThrow('files[0].url is not a safe name')
  })

  it('rejects release assets outside the exact target basename contract', async () => {
    const fixture = await createFixture()
    await writeFile(
      path.join(
        path.dirname(fixture.paths.windowsZip),
        'FastDownload-2.0.0.exe'
      ),
      Buffer.from('unexpected executable')
    )

    await expect(
      assembleReleaseArtifacts({
        inputDirectory: fixture.input,
        outputDirectory: fixture.output,
        version: VERSION,
      })
    ).rejects.toThrow(
      'win32-x64: unexpected release asset FastDownload-2.0.0.exe'
    )
  })

  it('allows only blockmaps belonging to exact target assets', async () => {
    const accepted = await createFixture()
    const expectedBlockmap = `${accepted.names.windowsExe}.blockmap`
    await writeFile(
      path.join(path.dirname(accepted.paths.windowsExe), expectedBlockmap),
      'blockmap'
    )
    await expect(
      assembleReleaseArtifacts({
        inputDirectory: accepted.input,
        outputDirectory: accepted.output,
        version: VERSION,
      })
    ).resolves.toMatchObject({
      assets: expect.arrayContaining([expectedBlockmap]),
    })

    const rejected = await createFixture()
    await writeFile(
      path.join(
        path.dirname(rejected.paths.windowsExe),
        'FastDownload-2.0.0.exe.blockmap'
      ),
      'orphaned blockmap'
    )
    await expect(
      assembleReleaseArtifacts({
        inputDirectory: rejected.input,
        outputDirectory: rejected.output,
        version: VERSION,
      })
    ).rejects.toThrow(
      'win32-x64: unexpected release asset FastDownload-2.0.0.exe.blockmap'
    )
  })

  it('rejects Windows installers swapped between x64 and arm64 inputs', async () => {
    const fixture = await createFixture()
    await rename(
      fixture.paths.windowsExe,
      path.join(
        path.dirname(fixture.paths.windowsExe),
        fixture.names.windowsArm64Exe
      )
    )
    await rename(
      fixture.paths.windowsArm64Exe,
      path.join(
        path.dirname(fixture.paths.windowsArm64Exe),
        fixture.names.windowsExe
      )
    )

    await expect(
      assembleReleaseArtifacts({
        inputDirectory: fixture.input,
        outputDirectory: fixture.output,
        version: VERSION,
      })
    ).rejects.toThrow(/win32-x64: unexpected release asset .*-arm64\.exe/)
  })

  it('does not delete or overwrite a non-empty output directory', async () => {
    const fixture = await createFixture()
    await mkdir(fixture.output)
    const marker = path.join(fixture.output, 'keep.txt')
    await writeFile(marker, 'keep')

    await expect(
      assembleReleaseArtifacts({
        inputDirectory: fixture.input,
        outputDirectory: fixture.output,
        version: VERSION,
      })
    ).rejects.toThrow('must be empty')
    await expect(readFile(marker, 'utf8')).resolves.toBe('keep')
  })
})

async function createFixture(version = VERSION) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'motrix-release-inputs-'))
  tempDirs.push(root)
  const input = path.join(root, 'input')
  const output = path.join(root, 'output')
  await mkdir(input)

  const names = {
    windowsExe: `FastDownload-Setup-${version}.exe`,
    windowsZip: `FastDownload-${version}-win.zip`,
    windowsArm64Exe: `FastDownload-Setup-${version}-arm64.exe`,
    windowsArm64Zip: `FastDownload-${version}-win-arm64.zip`,
  }
  const contents = {
    windowsExe: Buffer.from('Windows x64 installer'),
    windowsZip: Buffer.from('Windows x64 ZIP'),
    windowsArm64Exe: Buffer.from('Windows ARM64 installer'),
    windowsArm64Zip: Buffer.from('Windows ARM64 ZIP'),
  }

  const windows = await makeTarget(input, 'win32-x64')
  const windowsExe = await writeAsset(
    windows,
    names.windowsExe,
    contents.windowsExe
  )
  const windowsZip = await writeAsset(
    windows,
    names.windowsZip,
    contents.windowsZip
  )
  const windowsManifest = path.join(windows, 'latest.yml')
  for (const manifest of [windowsManifest, path.join(windows, 'beta.yml')]) {
    await writeManifest(
      manifest,
      version,
      [{ name: names.windowsExe, content: contents.windowsExe }],
      names.windowsExe
    )
  }

  const windowsArm64 = await makeTarget(input, 'win32-arm64')
  const windowsArm64Exe = await writeAsset(
    windowsArm64,
    names.windowsArm64Exe,
    contents.windowsArm64Exe
  )
  const windowsArm64Zip = await writeAsset(
    windowsArm64,
    names.windowsArm64Zip,
    contents.windowsArm64Zip
  )
  for (const manifest of ['latest.yml', 'beta.yml']) {
    await writeManifest(
      path.join(windowsArm64, manifest),
      version,
      [{ name: names.windowsArm64Exe, content: contents.windowsArm64Exe }],
      names.windowsArm64Exe
    )
  }

  return {
    contents,
    input,
    names,
    output,
    paths: {
      windowsArm64Exe: windowsArm64Exe.path,
      windowsArm64Zip: windowsArm64Zip.path,
      windowsExe: windowsExe.path,
      windowsManifest,
      windowsZip: windowsZip.path,
    },
  }
}

async function makeTarget(input: string, target: string) {
  const directory = path.join(input, `release-input-${target}`, 'release')
  await mkdir(directory, { recursive: true })
  return directory
}

async function writeAsset(
  directory: string,
  name: string,
  content = Buffer.from(name)
) {
  const file = path.join(directory, name)
  await writeFile(file, content)
  return { content, path: file }
}

async function writeManifest(
  file: string,
  version: string,
  assets: Array<{ name: string; content: Buffer }>,
  legacyName: string
) {
  const legacy = assets.find((asset) => asset.name === legacyName)
  if (!legacy) throw new Error(`Missing legacy fixture ${legacyName}`)
  const checksum = sha512(legacy.content)
  await writeFile(
    file,
    dump({
      version,
      files: assets.map((asset) => ({
        url: asset.name,
        sha512: sha512(asset.content),
        size: asset.content.length,
      })),
      path: legacyName,
      sha512: checksum,
      releaseDate: '2026-07-31T00:00:00.000Z',
    })
  )
}

function sha512(content: Buffer) {
  return createHash('sha512').update(content).digest('base64')
}
