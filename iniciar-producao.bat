@echo off
chcp 65001 >nul
title Acaiteria Cantalice - PDV (Producao)

:: Garante que o script execute na pasta do projeto
cd /d "%~dp0"

:: Se o servidor ja estiver rodando na porta 3000, apenas abre o navegador e encerra
netstat -ano | findstr ":3000 " | findstr "LISTENING" >nul
if %errorlevel% equ 0 (
    start "" "http://localhost:3000"
    exit /b 0
)

set "LOG_FILE=%TEMP%\cantalice-pdv-producao.log"

(
    echo ===================================================
    echo [%date% %time%] Iniciando Acaiteria Cantalice - PDV
    echo ===================================================

    echo [1/4] Verificando branch de producao ^(prod^)...
    git checkout prod
    if errorlevel 1 (
        echo [AVISO] Nao foi possivel alternar para a branch prod. Continuando na branch atual...
    )

    echo [2/4] Atualizando o sistema ^(git pull^)...
    git pull origin prod
    if errorlevel 1 (
        echo [AVISO] Nao foi possivel buscar atualizacoes online. Iniciando versao local...
    )

    echo [3/4] Verificando dependencias e gerando build de producao...
    if not exist "node_modules\" (
        echo Instalando dependencias pela primeira vez...
        call npm install
    )
    call npm run build

    echo [4/4] Iniciando servidor de producao em http://localhost:3000 ...
    call npm run preview
) > "%LOG_FILE%" 2>&1
