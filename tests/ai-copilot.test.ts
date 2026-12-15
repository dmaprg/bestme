import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newAiConfig } from '../src/core/settings'
import { AiService } from '../src/main/ai'
import { copilotEnvironment, copilotLoginArgs, copilotPowerShellCommand } from '../src/main/ai/copilot'

const cli = vi.hoisted(() => ({
  start: vi.fn(),
  getAuthStatus: vi.fn(),
  listModels: vi.fn(),
  forceStop: vi.fn(),
  createSession: vi.fn()
}))
const construct = vi.hoisted(() => vi.fn(function (_options: { env: NodeJS.ProcessEnv }) { return cli }))
vi.mock('@github/copilot-sdk', () => ({ CopilotClient: construct }))
vi.mock('electron', () => ({
  app: { isPackaged: false, getAppPath: () => '/fixture/app', getPath: () => '/fixture/app-data' }
}))
vi.mock('node:fs/promises', () => ({ mkdir: vi.fn() }))

describe('Copilot sign-in and status', () => {
  beforeEach(() => {
    vi.resetAllMocks()
    cli.start.mockResolvedValue(undefined)
    cli.forceStop.mockResolvedValue(undefined)
  })

  it('uses a fixed login command even when an app path contains shell metacharacters and Unicode quotes', () => {
    const binary = "C:\\BestMe $env:X ’路径'; & run-me\\copilot.exe"
    const encoded = copilotPowerShellCommand(binary)
    const command = Buffer.from(encoded, 'base64').toString('utf16le')
    expect(copilotLoginArgs).toEqual(['--no-auto-update', 'login', '--device-code'])
    expect(command).toContain("& $binary '--no-auto-update' 'login' '--device-code'")
    expect(command).toContain(Buffer.from(binary, 'utf16le').toString('base64'))
    expect(command).not.toContain(binary)
    expect(command).not.toContain('run-me')
  })

  it('does not pass shell approval or credential environment variables to the SDK', () => {
    const env = copilotEnvironment({
      GH_TOKEN: 'gh-secret', github_token: 'env-secret', COPILOT_GITHUB_TOKEN: 'copilot-secret',
      COPILOT_ALLOW_ALL: 'true', COPILOT_HOME: 'old', PATH: 'fixture'
    }, 'dedicated', true)
    expect(env).toMatchObject({
      COPILOT_HOME: 'dedicated', COPILOT_ALLOW_PROCESS_SPAWN: 'false', PATH: 'fixture'
    })
    expect(JSON.stringify(env)).not.toContain('secret')
    expect(env).not.toHaveProperty('COPILOT_ALLOW_ALL')
  })

  it('guides signed-out users back to the terminal without listing models or generating', async () => {
    const config = newAiConfig('copilot')
    cli.getAuthStatus.mockResolvedValue({ isAuthenticated: false })
    await expect(new AiService().status(config)).resolves.toMatchObject({
      connected: false, models: [], detail: expect.stringContaining('Open Copilot sign-in terminal')
    })
    expect(cli.listModels).not.toHaveBeenCalled()
    expect(cli.createSession).not.toHaveBeenCalled()
    expect(cli.forceStop).toHaveBeenCalledTimes(2)
  })

  it('reuses the ordinary CLI login if BestMe has no separate sign-in', async () => {
    cli.getAuthStatus.mockResolvedValueOnce({ isAuthenticated: false })
      .mockResolvedValueOnce({ isAuthenticated: true, authType: 'user' })
    cli.listModels.mockResolvedValue([{ id: 'fixture' }])
    await expect(new AiService().status(newAiConfig('copilot'))).resolves.toMatchObject({
      connected: true, models: ['fixture'], detail: expect.stringContaining('existing Copilot CLI login')
    })
    expect(construct.mock.calls[0][0].env).toHaveProperty('COPILOT_HOME')
    expect(construct.mock.calls[1][0].env).not.toHaveProperty('COPILOT_HOME')
  })

  it('respects an explicit choice of the separate login without falling back', async () => {
    cli.getAuthStatus.mockResolvedValue({ isAuthenticated: false })
    await expect(new AiService().status({ ...newAiConfig('copilot'), copilotLogin: 'bestme' })).resolves.toMatchObject({ connected: false })
    expect(construct).toHaveBeenCalledOnce()
  })

  it('rejects GitHub CLI auth for inference even if the SDK reports signed in', async () => {
    const config = { ...newAiConfig('copilot'), model: 'test', cloudManual: true }
    cli.getAuthStatus.mockResolvedValue({ isAuthenticated: true, authType: 'gh-cli' })
    await expect(new AiService().session(config, undefined, 'manual').generate('Fixture', {}))
      .rejects.toThrow('Open Copilot sign-in terminal')
    expect(cli.createSession).not.toHaveBeenCalled()
  })

  it('reports the signed-in model catalog without leaking account fields or issuing a prompt', async () => {
    const config = { ...newAiConfig('copilot'), model: 'beta' }
    cli.getAuthStatus.mockResolvedValue({ isAuthenticated: true, authType: 'user', login: 'test-account' })
    cli.listModels.mockResolvedValue([{ id: 'beta' }, { id: 'beta' }, { id: 'blocked', policy: { state: 'disabled' } }, { id: 'alpha' }])
    const status = await new AiService().status(config)
    expect(status).toMatchObject({ connected: true, models: ['alpha', 'beta'], selectedModelAvailable: true })
    expect(JSON.stringify(status)).not.toContain('test-account')
    expect(cli.createSession).not.toHaveBeenCalled()
  })
})
