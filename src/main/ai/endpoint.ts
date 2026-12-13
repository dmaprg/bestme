import { defaultAiEndpoints, type AiConfig } from '../../core/settings'

export function providerUrl(config: AiConfig): URL {
  let url: URL
  try { url = new URL(config.endpoint.trim() || defaultAiEndpoints[config.provider]) } catch {
    throw new Error('Enter a complete AI API base URL, including http:// or https://.')
  }
  if ((url.protocol !== 'https:' && !(config.provider === 'local' && url.protocol === 'http:'))
    || url.username || url.password || url.search || url.hash) {
    throw new Error('Use an HTTPS API base URL (HTTP is allowed for your local AI endpoint).')
  }
  return url
}
