# Script para enviar o projeto para https://github.com/IsackTargino/validator_ncm_agente
# Execute no PowerShell ou no Git Bash (na pasta do projeto).

Set-Location $PSScriptRoot

# Inicializa o repositório Git se ainda não existir
if (-not (Test-Path .git)) {
    Write-Host "Inicializando repositório Git..." -ForegroundColor Cyan
    git init
    git branch -M main
}

# Adiciona todos os arquivos e faz commit (se houver alterações)
Write-Host "Adicionando arquivos..." -ForegroundColor Cyan
git add .
$count = git rev-list --count HEAD 2>$null; if (-not $count) { $count = 0 }
$msg = if ([int]$count -eq 0) { "Initial commit: validator NCM agente" } else { "Atualização do projeto" }
$commitOutput = git commit -m $msg 2>&1
if ($LASTEXITCODE -ne 0) {
    Write-Host "Nenhuma alteração para commitar (ou já está tudo commitado)." -ForegroundColor Yellow
} else {
    Write-Host "Commit realizado." -ForegroundColor Green
}

# Configura o remote
Write-Host "`nConfigurando remote origin..." -ForegroundColor Cyan
$remoteExists = git remote get-url origin 2>$null
if ($LASTEXITCODE -ne 0) {
    git remote add origin https://github.com/IsackTargino/validator_ncm_agente.git
} else {
    git remote set-url origin https://github.com/IsackTargino/validator_ncm_agente.git
}

Write-Host "Remote:" -ForegroundColor Cyan
git remote -v

# Envia para o GitHub
Write-Host "`nEnviando para GitHub (branch main)..." -ForegroundColor Cyan
git push -u origin main

Write-Host "`nConcluido!" -ForegroundColor Green
