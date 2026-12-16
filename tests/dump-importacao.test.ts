import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  analisarDumpSql,
  tipoComandoBanco
} from '../src/shared/sql.ts'

test('USE em várias formas é localizado', () => {
  const analise = analisarDumpSql(`-- comentário
/*!40100 SET NAMES utf8mb4 */;
USE banco_um;
use \`outro-banco\`;
USE
\t\`terceiro\` ;
SELECT 'USE falso' AS x;
-- USE no comentario
USE banco_um;
`)
  assert.deepEqual(analise.bancosUse, ['banco_um', 'outro-banco', 'terceiro'])
})

test('CREATE/DROP DATABASE e SCHEMA com IF EXISTS/NOT EXISTS', () => {
  const analise = analisarDumpSql(
    'DROP DATABASE IF EXISTS `velho`;\nCREATE DATABASE IF NOT EXISTS novo_db;\nCREATE SCHEMA outro_schema;\nUSE outro_schema;'
  )
  assert.deepEqual(analise.bancosApagados, ['velho'])
  assert.deepEqual(analise.bancosCriados, ['novo_db', 'outro_schema'])
  assert.deepEqual(analise.bancosUse, ['outro_schema'])
})

test('charset SET NAMES com e sem aspas', () => {
  assert.equal(analisarDumpSql('SET NAMES utf8mb4;').charset, 'utf8mb4')
  assert.equal(analisarDumpSql("SET NAMES 'latin1';").charset, 'latin1')
})

test('versão do servidor sai do cabeçalho do dump', () => {
  const mysqldump = analisarDumpSql(
    '-- MySQL dump 10.13 Distrib 8.0.36, for Linux (x86_64)\n-- Server version\t5.7.44\n'
  )
  assert.equal(mysqldump.versaoServidor, '5.7.44')
  const maria = analisarDumpSql('-- MariaDB dump 10.19 Distrib 11.4.2-MariaDB, for Linux\n')
  assert.equal(maria.versaoServidor, '11.4.2-MariaDB')
})

test('nomes qualificados e DELIMITER são detectados', () => {
  const analise = analisarDumpSql(
    'SELECT * FROM outros.tabela;\nSELECT * FROM `app`.`pedidos`;\nDELIMITER $$\nCREATE PROCEDURE p() BEGIN SELECT 1; END$$\nDELIMITER ;'
  )
  assert.deepEqual(analise.bancosQualificados, ['outros', 'app'])
  assert.equal(analise.temDelimiter, true)
})

test('USE dentro de string não conta', () => {
  const analise = analisarDumpSql("INSERT INTO t VALUES ('USE banco_falso;');")
  assert.deepEqual(analise.bancosUse, [])
})

test('tipoComandoBanco classifica só o comando de troca de banco', () => {
  assert.equal(tipoComandoBanco('USE `x`'), 'use')
  assert.equal(tipoComandoBanco('-- nota\nCREATE DATABASE IF NOT EXISTS x'), 'create')
  assert.equal(tipoComandoBanco('DROP DATABASE IF EXISTS x'), 'drop')
  assert.equal(tipoComandoBanco('CREATE SCHEMA x'), 'create')
  assert.equal(tipoComandoBanco('CREATE TABLE use_x (id INT)'), null)
  assert.equal(tipoComandoBanco('SELECT * FROM use_x'), null)
  assert.equal(tipoComandoBanco('USE_INNER JOIN t ON 1=1'), null)
})

test('@@GLOBAL de cabeçalho e alias.coluna não são bancos qualificados', () => {
  const analise = analisarDumpSql(
    "SET @@GLOBAL.GTID_PURGED='x';\nSET @@SESSION.sql_mode='';\nSELECT c.nome, p.total FROM clientes c JOIN pedidos p ON p.id = c.id;"
  )
  assert.deepEqual(analise.bancosQualificados, [])
})

test('qualificado em FROM/JOIN continua detectado', () => {
  const analise = analisarDumpSql(
    'SELECT * FROM outro_banco.tabela;\nINSERT INTO `app`.`pedidos` SELECT 1;\nJOIN matriz_clientes.enderecos e ON 1=1;'
  )
  // INSERT INTO qualificado não é posição FROM/JOIN: só os dois primeiros FROM/JOIN contam
  assert.deepEqual(analise.bancosQualificados, ['outro_banco', 'matriz_clientes'])
})

import { reescreverBancoQualificado } from '../src/shared/sql.ts'

test('reescreve qualificador do banco do arquivo para o destino', () => {
  assert.equal(
    reescreverBancoQualificado('INSERT INTO `banco`.`t` VALUES (1)', ['banco'], 'novo'),
    'INSERT INTO `novo`.`t` VALUES (1)'
  )
  assert.equal(
    reescreverBancoQualificado('SELECT * FROM banco.tabela x', ['BANCO'], 'novo'),
    'SELECT * FROM `novo`.tabela x'
  )
  assert.equal(
    reescreverBancoQualificado(
      'CREATE TRIGGER trg AFTER INSERT ON `banco`.`t` FOR EACH ROW SELECT 1',
      ['banco'],
      'novo'
    ),
    'CREATE TRIGGER trg AFTER INSERT ON `novo`.`t` FOR EACH ROW SELECT 1'
  )
})

test('não toca string, comentário, outro banco nem @@GLOBAL', () => {
  assert.equal(
    reescreverBancoQualificado("INSERT INTO outro.t VALUES ('banco.foi')", ['banco'], 'novo'),
    "INSERT INTO outro.t VALUES ('banco.foi')"
  )
  assert.equal(
    reescreverBancoQualificado(
      "-- banco.tabela nao conta\nSELECT * FROM banco.tabela",
      ['banco'],
      'novo'
    ),
    '-- banco.tabela nao conta\nSELECT * FROM `novo`.tabela'
  )
  assert.equal(
    reescreverBancoQualificado('SET @@GLOBAL.GTID_PURGED=x', ['GLOBAL'], 'novo'),
    'SET @@GLOBAL.GTID_PURGED=x'
  )
  assert.equal(
    reescreverBancoQualificado('SELECT c.nome FROM clientes c', ['banco'], 'novo'),
    'SELECT c.nome FROM clientes c'
  )
})
