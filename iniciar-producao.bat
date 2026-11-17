@echo off
chcp 65001 >nul
title Acaiteria Cantalice - PDV (Producao)

:: Garante que o script execute na pasta do projeto (mesmo se chamado via atalho na Area de Trabalho)
cd /d "%~dp0"

echo ===================================================
echo   ACAITERIA CANTALICE - SISTEMA PDV (PRODUCAO)
echo ===================================================
echo.

echo [1/4] Verificando branch de producao (prod)...
git checkout prod
if %errorlevel% neq 0 (
    echo [AVISO] Nao foi possivel alternar para a branch prod. Continuando na branch atual...
)

echo.
echo [2/4] Atualizando o sistema (git pull)...
git pull origin prod
if %errorlevel% neq 0 (
    echo [AVISO] Nao foi possivel buscar atualizacoes online ^(verifique a internet^). Iniciando versao local...
)

echo.
echo [3/4] Verificando dependencias e gerando build de producao...
if not exist "node_modules\" (
    echo Instalando dependencias pela primeira vez...
    call npm install
)
call npm run build

echo.
echo [4/4] Iniciando servidor de producao em http://localhost:3000 ...
echo Pressione CTRL+C para encerrar o sistema.
echo.
call npm run preview

pause
