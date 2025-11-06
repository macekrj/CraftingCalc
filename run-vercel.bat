@echo off
REM --------------------------------------------------------------
REM   START VERCEL DEV SERVER (Windows batch file)
REM --------------------------------------------------------------

REM If you don’t have Vercel CLI installed globally, the first
REM time you run this script it will install it for you.
WHERE vercel >nul 2>&1
IF %ERRORLEVEL% NEQ 0 (
    echo Installing Vercel CLI globally...
    npm i -g vercel
)

REM Install (or update) node_modules – safe to run repeatedly
echo Installing project dependencies...
npm install

echo --------------------------------------------------------------
echo Starting Vercel dev server...
echo --------------------------------------------------------------
rem  Use the Vercel dev command; it will watch your files and
rem  serve them on http://localhost:3000 (default)
vercel dev

REM Keep the window open after the server stops (so you can see errors)
pause
