@echo off
 
 if not exist %~sdp0\%~n0 md %~sdp0\%~n0
 
 set /a cc=0
 for /l %%a in (1 1 10 ) do (
 set /a cc+=1
 echo:
 set cc
 set target=target%%a
  
 
call echo call :touch "%~sdp0\%~n0\%%target%%.desc"
 >nul call :touch "%~sdp0\%~n0\%%target%%.desc"
    
  call echo dir /b   "%~sdp0\%~n0\%%target%%.desc"  
  call dir /b   "%~sdp0\%~n0\%%target%%.desc"  
 )
 
 goto :eof
 
 

:touchclear
md "%~dp1"
echo: 2>"%~1"
:touch
md "%~dp1"
if not exist "%~1" echo: 2>"%~1"

goto :eof
 
 
 
  goto :eof
 -----------
 @echo off
 
 if not exist %~sdp0\%~n0 md %~sdp0\%~n0
 
 set /a cc=0
 for /l %%a in (1 1 10 ) do (
 set /a cc+=1
 set cc
 set target=target%%a
  
 call echo: 2 to "%~sdp0\%~n0\%%target%%.desc"
 >nul call echo: 2>>"%~sdp0\%~n0\%%target%%.desc"
  call echo dir /b   "%~sdp0\%~n0\%%target%%.desc"  
  call dir /b   "%~sdp0\%~n0\%%target%%.desc"  
 )
 
 goto :eof