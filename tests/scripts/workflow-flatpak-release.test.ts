import { readFileSync } from 'node:fs'
import { load } from 'js-yaml'
import { describe, expect, it } from 'vitest'

interface Step {
  name?: string
  uses?: string
  if?: string
  run?: string
  with?: Record<string, unknown>
}

interface Workflow {
  on: Record<string, unknown>
  concurrency: Record<string, unknown>
  jobs: Record<
    string,
    {
      needs?: string | string[]
      uses?: string
      if?: string
      with?: Record<string, unknown>
      steps?: Step[]
      container?: { image: string; options: string; volumes?: string[] }
    }
  >
}

const flatpak = load(
  readFileSync('.github/workflows/flatpak.yml', 'utf8')
) as Workflow
const release = load(
  readFileSync('.github/workflows/release.yml', 'utf8')
) as Workflow

describe('Flatpak release gate', () => {
  it('keeps SDK deployment updates off the container overlay without hiding preinstalled runtimes', () => {
    // A bare destination creates a fresh Docker volume populated from the image;
    // a host bind mount would instead hide its preinstalled SDK and remotes.
    expect(flatpak.jobs.build?.container).toMatchObject({
      image: expect.stringMatching(/@sha256:[a-f0-9]{64}$/),
      options: '--privileged',
      volumes: ['/var/lib/flatpak'],
    })
  })

  it('stays callable but outside the Windows-only release run', () => {
    expect(flatpak.on.workflow_call).toEqual({
      inputs: {
        'release-version': {
          description: expect.any(String),
          required: false,
          default: '',
          type: 'string',
        },
      },
    })
    // FastDownload publishes Windows only, so Flatpak never gates assembly.
    expect(release.jobs.flatpak).toBeUndefined()
    expect(release.jobs.assemble?.needs).not.toContain('flatpak')
    expect(release.jobs.assemble?.if).not.toContain('needs.flatpak')
    expect(
      (release.jobs.assemble?.steps ?? []).some((step) =>
        String(step.with?.name ?? '').startsWith('flatpak-release-')
      )
    ).toBe(false)
    expect(flatpak.concurrency['cancel-in-progress']).toBe(
      `\${{ inputs.release-version == '' }}`
    )
    expect(flatpak.concurrency.group).toContain('github.workflow')
  })

  it('pins the source to the event revision and checks the preflight version', () => {
    const prepare = flatpak.jobs.sources?.steps?.find(
      (step) => step.name === 'Prepare checked-out source for Flatpak'
    )
    expect(prepare?.run).toContain('--ref "$GITHUB_SHA"')
    expect(prepare?.run).toContain('--version "$RELEASE_VERSION"')
    const builder = flatpak.jobs.build?.steps?.find(
      (step) => step.name === 'Build Flatpak bundle'
    )
    expect(builder?.with?.branch).toBe(`\${{ needs.sources.outputs.branch }}`)
  })

  it('uploads only after installed-bundle and native-messaging checks, including in PR CI', () => {
    const steps = flatpak.jobs.build?.steps ?? []
    const install = steps.findIndex(
      (step) => step.name === 'Smoke-test installed payload'
    )
    const companion = steps.findIndex(
      (step) =>
        step.name ===
        'Smoke-test Browser Native Messaging through the host companion'
    )
    const upload = steps.findIndex(
      (step) => step.name === 'Upload verified Flatpak release bundle'
    )
    expect(install).toBeGreaterThanOrEqual(0)
    expect(companion).toBeGreaterThan(install)
    expect(upload).toBeGreaterThan(companion)
    expect(steps[upload]?.if).toBeUndefined()
    expect(steps[upload]?.with).toMatchObject({
      name: `flatpak-release-\${{ matrix.electron_arch }}`,
      path: 'flatpak-release/*.flatpak',
      'if-no-files-found': 'error',
    })
    expect(
      steps.find((step) => step.name === 'Build Flatpak bundle')?.with?.[
        'upload-artifact'
      ]
    ).toBe(false)
    expect(steps[install]?.run).toContain('--show-ref')
    expect(steps[install]?.run).toContain(
      "root.find('releases/release').get('version') == sys.argv[2]"
    )
  })
})
