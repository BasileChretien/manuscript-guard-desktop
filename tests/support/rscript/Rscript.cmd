@rem Takes R's place where there may be no R: a program of the computer's, which starts another one.
@if "%~1"=="--version" (echo Rscript 0.0.0) else powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0write.ps1" "%~2"
