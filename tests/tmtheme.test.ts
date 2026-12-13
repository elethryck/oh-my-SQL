import { test } from 'node:test'
import assert from 'node:assert/strict'
import { lerPlist } from '../src/shared/plist.ts'
import { tmThemeParaVSCode } from '../src/shared/tmtheme.ts'
import type { TmThemeBruto } from '../src/shared/tmtheme.ts'

const XML = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>name</key>
  <string>Meu Tema</string>
  <key>settings</key>
  <array>
    <dict>
      <key>settings</key>
      <dict>
        <key>background</key>
        <string>#282c34</string>
        <key>foreground</key>
        <string>#abb2bf</string>
        <key>caret</key>
        <string>#528bff</string>
        <key>selection</key>
        <string>#3e4451</string>
        <key>lineHighlight</key>
        <string>#2c313c</string>
      </dict>
    </dict>
    <dict>
      <key>scope</key>
      <string>comment, punctuation.definition.comment</string>
      <key>settings</key>
      <dict>
        <key>foreground</key>
        <string>#5c6370</string>
        <key>fontStyle</key>
        <string>italic</string>
      </dict>
    </dict>
    <dict>
      <key>scope</key>
      <string>keyword, storage</string>
      <key>settings</key>
      <dict>
        <key>foreground</key>
        <string>#c678dd</string>
      </dict>
    </dict>
    <dict>
      <key>scope</key>
      <string>string</string>
      <key>settings</key>
      <dict>
        <key>foreground</key>
        <string>#98c379</string>
      </dict>
    </dict>
  </array>
</dict>
</plist>`

test('lê o plist de um tmTheme', () => {
  const dados = lerPlist(XML) as TmThemeBruto
  assert.equal(dados.name, 'Meu Tema')
  assert.equal(dados.settings?.length, 4)
  assert.equal(dados.settings?.[0].settings?.background, '#282c34')
  assert.equal(
    dados.settings?.[1].scope,
    'comment, punctuation.definition.comment'
  )
})

test('traduz cores globais do tmTheme para colors do VS Code', () => {
  const json = tmThemeParaVSCode(lerPlist(XML) as TmThemeBruto)
  assert.equal(json.colors['editor.background'], '#282c34')
  assert.equal(json.colors['editor.foreground'], '#abb2bf')
  assert.equal(json.colors['editorCursor.foreground'], '#528bff')
  assert.equal(json.colors['editor.selectionBackground'], '#3e4451')
  assert.equal(json.colors['editor.lineHighlightBackground'], '#2c313c')
})

test('escopos do tmTheme viram tokenColors (sem o bloco global)', () => {
  const json = tmThemeParaVSCode(lerPlist(XML) as TmThemeBruto)
  assert.equal(json.tokenColors.length, 3)
  assert.deepEqual(json.tokenColors[0], {
    scope: 'comment, punctuation.definition.comment',
    settings: { foreground: '#5c6370' }
  })
  assert.deepEqual(json.tokenColors[2], {
    scope: 'string',
    settings: { foreground: '#98c379' }
  })
})

test('plist sem cores não quebra', () => {
  const vazio = tmThemeParaVSCode(lerPlist('<plist><dict/></plist>') as TmThemeBruto)
  assert.deepEqual(vazio.colors, {})
  assert.deepEqual(vazio.tokenColors, [])
})
