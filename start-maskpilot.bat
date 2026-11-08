@echo off
setlocal EnableExtensions DisableDelayedExpansion

pushd "%~dp0"
if errorlevel 1 goto directory_error

where node.exe >nul 2>&1
if errorlevel 1 goto node_missing
where npm.cmd >nul 2>&1
if errorlevel 1 goto npm_missing

if not exist "node_modules\typescript\package.json" goto dependencies_missing
if not exist "node_modules\electron\package.json" goto dependencies_missing

rem Electron must run as the desktop application, not as a Node process.
set "ELECTRON_RUN_AS_NODE="
echo Starting MaskPilot...
call npm.cmd run desktop:electron
set "launcher_exit=%errorlevel%"
if "%launcher_exit%"=="0" goto finish
echo.
echo MaskPilot exited with code %launcher_exit%. Review the messages above.
goto failure

:node_missing
echo Node.js is missing. Install Node.js, then reopen this launcher.
goto prerequisite_failure

:npm_missing
echo npm is missing. Install Node.js with npm, then reopen this launcher.
goto prerequisite_failure

:dependencies_missing
echo Project dependencies are missing. Run npm install in this directory:
echo "%CD%"
echo If the Electron binary is missing, run npm run desktop:install-electron.

:prerequisite_failure
set "launcher_exit=1"

:failure
echo.
pause

:finish
popd
endlocal & exit /b %launcher_exit%

:directory_error
echo Cannot open the MaskPilot project directory.
pause
endlocal & exit /b 1
