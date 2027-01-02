import { readFileSync } from 'node:fs'

const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
const target = manifest.devDependencies['@deepseek-ai/dsh-client-ui-settings-models']
const version = manifest.version
const release = `[\`${version}\`](https://github.com/MoFeng2223/dsh-claude-provider/releases/tag/v${version})`
const sourceCommand = `npx @deepseek-ai/dsh@${target} plugin --profile web add ./dist/mofeng2223-dsh-claude-provider-*.tgz`

for (const [file, sourceLabel] of [
  ['README.md', `For the current source targeting \`${target}\`:`],
  ['README.zh-CN.md', `当前源码适配 \`${target}\`：`],
]) {
  const text = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
  const lines = text.split(/\r?\n/)
  const pair = lines.some(line => {
    const cells = line.split('|').map(cell => cell.trim())
    return cells.length === 4 && cells[0] === '' && cells[3] === '' &&
      cells[1].includes(`\`${target}\``) && cells[2] === release
  })
  if (!pair || !text.includes(sourceLabel) || !lines.includes(sourceCommand)) {
    throw new Error(`${file}: update the release pair and source install example for DSH ${target}, provider ${version}`)
  }
}
console.log(`Release documentation matches DSH ${target}, provider ${version}`)
