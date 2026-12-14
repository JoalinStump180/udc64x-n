@echo off
cls
set arg1=%~1
set yourcommand=%~1
@if not defined arg1 (
echo %~n0 yourcommand - it just do this : 
echo wmic process where "name like '%%yourcommand%%'" get processid,commandline 
echo keep in mind  , for wmic , the yourcommand is case-Sensitive !
goto :eof
)
set suc=1

echo %*|findstr /i  /l /c:*&& (echo   do not use '*'     for  wmic process where "name like '%%%1%%'" get name,processid,commandline,executablepath&goto :eof)

 rem call echo cmd /c wmic process where "name like '%%%1%%'" get name,processid,commandline,executablepath  
 cmd /c wmic process where "commandline like '%%%1%%'" get name,processid,commandline,executablepath |findstr /l /i /v /c:"wmic process where"    /c:findstr    /c:commandline  /c:"/S /D /c"  /c:"没有可用实例"
goto :eof
  