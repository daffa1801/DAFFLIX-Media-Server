@echo off
title Localflix Media Server
color 0A

echo ========================================================
echo                 WELCOME TO LOCALFLIX
echo         Your Personal Home Streaming Server
echo ========================================================
echo.
echo Menyiapkan server...

:: Bersihkan Port 5000 terlebih dahulu jika masih tersisa proses aktif dari sesi sebelumnya
echo Memeriksa dan membersihkan Port 5000...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :5000') do (
    taskkill /F /PID %%a >nul 2>&1
)

:: Check if Node.js is installed
node -v >nul 2>&1
if errorlevel 1 goto NO_NODE

:: Check if node_modules exists, if not run npm install
if not exist node_modules (
    echo Menginstal dependensi untuk pertama kali - ini hanya sekali saja...
    call npm install
)

if not exist node_modules goto NO_MODULES

echo.
echo Memulai server...
echo.
color 0F
:: Membuka browser secara otomatis setelah jeda 2 detik agar server siap menerima koneksi
start /b cmd /c "timeout /t 2 /nobreak >nul && start http://localhost:5000"
node server.js
if errorlevel 1 goto SERVER_ERROR
goto END

:NO_NODE
color 0C
echo.
echo [ERROR] Node.js tidak terdeteksi!
echo Harap instal Node.js terlebih dahulu dari: https://nodejs.org/
echo Setelah menginstal Node.js, silakan buka kembali file ini.
echo.
pause
exit

:NO_MODULES
color 0C
echo.
echo [ERROR] Gagal menginstal dependensi!
echo Pastikan Anda terhubung ke internet dan jalankan kembali file ini.
echo.
pause
exit

:SERVER_ERROR
color 0C
echo.
echo.
echo [ERROR] Server terhenti secara tidak terduga.
goto CLEANUP

:END
goto CLEANUP

:CLEANUP
echo.
echo Menghentikan server dan membersihkan Port 5000...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :5000') do (
    taskkill /F /PID %%a >nul 2>&1
)
echo Selesai! Port 5000 telah dibersihkan secara total.
echo.
pause
exit
