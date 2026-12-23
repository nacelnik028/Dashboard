@echo off
chcp 65001 >nul
title Panel pro tablet
cd /d "%~dp0"
node server.js
pause
