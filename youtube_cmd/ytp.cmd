@echo off 

echo:%date% %time% %~nx0 %* >>"c:\users0\my\call_log_%~nx0.txt"

goto :do
set ytt_timeout=
:help
Usage: 
            yttplaylist  youtube_playlist_url
            yttplaylist  force youtube_playlist_url
            yttplaylist  list 3 - list the most 3 recently download
                  
                  use yt-dlp, to make a
                  list of "%%(original_url)s;     %%(playlist_uploader)s %%(playlist_uploader_id)s %%(playlist_title)s  %%(uploader).13s %%(uploader_id)s  ---- [%%(id)s] %%(title)s  " 
                  will be saved in the same dir of this batch , by the name of %%(playlist_uploader)s [%%(playlist_uploader_id)s]


goto :eof

:do1


 for /r "%~sdp0\" %%c in ("uploaderSUC*.txt") do echo %%c
 
      for /r "%~sdp0\" %%c in ("uploadersuc*.txt") do 2>nul >nul set /a 3/cc&&(echo:&echo:&echo             %%~tc /%%~zc/  "%%c"&head -n 4 "%%c"|findstr /i  /c:"watch?v=" /c:playlist&&set /a cc-=1)




goto eof




 :Do
if /i "%~1"=="call"  call :%2 %3 %4 %5 %6 %7 %8 %9&goto :eof
 
if /i "%~1"=="help"  ( call heredoc %~dpnx0&goto :eof)
if /i "%~1"=="" (echo yt-dlp --skip-download -I 1:1  --print "%%(playlist_count)s  %%(playlist_uploader).16s %%(playlist_uploader_id)s %%(playlist_title).66s youtubeplaylist[%%(playlist_id)s]"   $arg1
echo yt-dlp --skip-download --print "%%(original_url)s;     %%(playlist_uploader)s %%(playlist_uploader_id)s %%(playlist_title)s  %%(uploader).13s %%(uploader_id)s  ---- [%%(id)s] [%%(upload_date)s]%%(title)s  "  --flat-playlist    %arg1%)|colorit blue
if /i "%~1"==""  set yttcmdline=yt-dlp --skip-download -I 1:1  --print "%%(playlist_count)s  %%(playlist_uploader).16s %%(playlist_uploader_id)s %%(playlist_title).66s youtubeplaylist[%%(playlist_id)s]" --flat-playlist   $arg1

if /i "%~1"==""        echo        output will be in : %~sdp0\list2\uploadSUC[playlistid]  %%(playlist_count)s  %%(playlist_uploader).16s %%(playlist_uploader_id)s %%(playlist_title).66s youtubeplaylist[%%(playlist_id)s].txt
if /i "%~1"=="list" call myhead "" %2&goto :eof
if /i "%~1"=="" echo     use '%~n0 list n'  to list the most recent n download content &goto :eof
if /i "%~1"=="" goto :eof
cls


echo:%*>>%~sdpn0_loga.txt
set arg1=%*
if   defined arg1 goto :arg1_yes

call heredoc %~dpnx0
echo           RECENT youtube playlist:
set cc=20
call myhead "" 80

if 1==0     for /r "%~sdp0\" %%c in ("uploaderSUC*.txt") do echo %%c
 
if 1==0      for /r "%~sdp0\" %%c in ("uploadersuc*.txt") do 2>nul >nul set /a 3/cc&&(echo:&echo:&echo             %%~tc /%%~zc/  "%%c"&head -n 4 "%%c"|findstr /i  /c:"watch?v=" /c:playlist&&set /a cc-=1)


rem call myhead "%~sdp0\"








goto :eof

 









:arg1_yes
echo in :arg1_yes %*



rem add some extra space
 :trim_ask
if not defined arg1 goto :eof
if "%arg1:~-1%"=="?" set "arg1=%arg1:~0,-1%"&goto :trim_ask

set "arg1=   %arg1:"=%    "
 set yttpforce=
 set forcedownload=
if not  "%arg1%"=="%arg1: force=%" set yttpforce=1&set forcedownload=1&set "arg1=%arg1: force=%"
 
 set arg1
 
:arg1
if not defined arg1 echo EMPTY ARGs&goto :eof
if defined arg1 if "%arg1:~-1%"==" "    set "arg1=%arg1:~0,-1%"&goto :arg1
call mycon309 >nul 2>nul
 
rem      echo findstr /l /i /s /c:"%arg1%"  "%~sdp0\upload*.txt*"
rem echo typedirs "%~sdp0\upload*.txt*"^|head -n 10 ^|findstr /l /i  /c:"%arg1%"  -- not ok for large files
rem      echo head -n 9 "%%x"^|findstr /l /i  /c:"%arg1%" --   ok for large files
rem findstr /l /s /c:"%*"  "%~sdp0\upload*.txt"

set finishfor=
rem      set finishfor
rem set fn=
 rem if playlistid==last_playlistid set fn=      ---- this should be modified into like this:
 rem @ = ? &
 if defined arg1 set "arg1_bak=%arg1%"
 if defined arg1 set "arg1=%arg1:?= _ %"
 if defined arg1 set "arg1=%arg1:&= _ %"
 if defined arg1 set "arg1=%arg1:@=list=%"
 if defined arg1 set "arg1=%arg1:watch=list=%"
    set arg1
    set take=
    for %%a in (%arg1%) do (
    if defined take echo take is %take%&set "take=%%a"
    if /i "%%a"=="list" set take=1
    
    
    )
    if not defined take set "take=%arg1%"
 :taken
 if not defined take set fn=&goto :taken_end
 set takethis=
     for /r "%~sdp0\" %%x in ("*%take%*.txt*") do (
 echo %%x    
     set takethis=%%x
)


:taken_end
set takethis
if not defined takethis set fn=
rem to be more aggressive  :  if  defined takethis set "fn=%takethis%"

echo test fn - note : fn might be empty from the beginning , 
set fn
 

set "arg1=%arg1_bak%"
 
 goto  :pre_finishfor
 :pre_finishfor
 
  if 1==0 for %%b in (  "[10]" "[9]"  "[8]"  "[7]"   "[6]"   "[5]"   "[4]"   "[3]"   "[2]"   "[1]"  ""                   ) do echo b is %%b& for /r "%~sdp0\" %%x in ("upload*suc*%%~b*.txt*") do echo        head -n 9 "%%x"^|findstr /l /i /n /c:"%arg1%"  /c:"%arg1:~3%"  &for /f "tokens=1* delims=:" %%y in ('head -n 9 "%%x"^|findstr /l /i /n  /c:"%arg1%"  /c:"%arg1:~3%"') do (  

if not defined finishfor set finishfor=%%x
if defined finishfor goto :finishfor
 )
 
 
 rem echo myhead^^^|findstr /l /i   /c:"%arg1%" /c:"%arg1:~3%"|colorit green
 
 
   for /f "tokens=1,2,* delims=:" %%x in ('myhead "" 80 ^|findstr /l /i  /c:"%arg1%" /c:"%arg1:~3%"')   do        (
 if not defined finishfor set finishfor=%%x:%%y
 call chompvar finishfor
 set finishfor 
 if defined finishfor echo HIT:%%x:%%y  on  %arg1%, will goto :show |colorit lightblue

if defined finishfor goto :finishfor
 )
 
 
goto :finishfor 

 
 

:finishfor
if defined finishfor echo  EXIST 1 or more Copy |colorit green
if defined finishfor set ytt_timeout=1
set finishfor 



 

if defined finishfor echo finishfor is present|colorit green
if not defined finishfor echo finishfor is NOT present|colorit 


rem goto :eof
rem goto :eof
 if defined finishfor if not defined forcedownload goto :show





 rem if playlistid==last_playlistid if defined fn goto :found_fn
 if defined fn goto :found_fn
 
 
 
 
 :find_fn
 
set fn=
echo yt-dlp --skip-download -I 1:1  --print "%%(playlist_count)s  %%(playlist_uploader).16s %%(playlist_uploader_id)s %%(playlist_title).66s youtubeplaylist[%%(playlist_id)s]" %arg1%
for /f "delims=" %%a in   ('yt-dlp --skip-download -I 1:1  --print "%%(playlist_count)s  %%(playlist_uploader).16s %%(playlist_uploader_id).36s %%(playlist_title).39s youtubeplaylist[%%(playlist_id)s]" %arg1%') do set "fn=%%~a"
set fn 




:found_fn
if not defined fn (
call  :manglename "uploaderFAIL_[%arg1%]"
) else (
call :manglename "uploaderSUC_%fn%"
)

rem set manglename|colorit lightblue
set already=


 


:select_newest
set sel=0
rem  for multiple output files , 
  for /l %%b in (50 -1 1) do if exist "%~sdp0\list2\%manglename%_[%%b].txt" (
  set /a sel=1+%%b
  
call set "manglename=%%manglename%%_[%%sel%%]"
goto :selected
  )
:select_thefirst
set manglename=%manglename%_[1]

:selected
rem manglename is postfixed with newest 's index, 
(echo in :selected %*
set manglename)|colorit green
rem in case of 51 for '50 -1 1'   , each slot is full , 
if exist "%~sdp0\%manglename%.txt"  echo in case of 51 for '50 -1 1'   , each slot is full , skip yt-dlp and goto :show |colorit yellow
if exist "%~sdp0\%manglename%.txt"  echo in case of 51 for '50 -1 1'   , each slot is full , |colorit 
if exist "%~sdp0\%manglename%.txt" set "finishfor=%~sdp0\%manglename%.txt"&set already=1&goto :show






  echo yt-dlp --skip-download --print "%%(original_url)s;     %%(playlist_uploader)s %%(playlist_uploader_id)s %%(playlist_title)s  %%(uploader).13s %%(uploader_id)s  ---- [%%(id)s] [%%(upload_date)s]%%(title)s  "  --flat-playlist    %arg1%
 
 
 
 
 
 :fileheader
 
 echo:;%*>"%~sdp0\list2\%manglename%.txt"
 <nul set/p=;>>"%~sdp0\list2\%manglename%.txt"
set fn>>"%~sdp0\list2\%manglename%.txt"
echo: >>"%~sdp0\list2\%manglename%.txt"
 if not exist "%~sdp0\list2" md "%~sdp0\list2"
 
  :filebody
 rem real payload
 call yt-dlp    --extractor-args "youtubetab:approximate_date"     --skip-download --print "%%(original_url)s;%%(filesize)s;   %%(playlist_uploader)s %%(playlist_uploader_id)s %%(playlist_title).66s %%(uploader).13s %%(uploader_id)s  ---- [%%(id)s][%%(upload_date)s] %%(title)s  duration=%%(duration)s"  --flat-playlist         %%arg1%%|   sed -e "s/$/\r/"  |tee -a "%~sdp0\list2\%manglename%.txt" >nul
 
   rem sed -e "s/$/\r/"  
 
 
 
 
set "finishfor=%~sdp0\list2\%manglename%.txt"




:show
call chompvar finishfor
(
findstr /n .* "%finishfor%"|head -n 5  
echo:.
echo:.
echo:.
echo:.
  findstr /n .* "%finishfor%"|tail -n 5 
)|findstr .*

rem findstr /n .*   "%finishfor%"|findstr /r /c:"^1:"  /c:"^2:" /c:"^3:" /c:"^4:" /c:"^5:"    


 dir  "%finishfor%"
 echo:
 if defined already echo ALREADY : %finishfor%, skip creating new|colorit green
 echo:In case of existing '%~sdp0\%manglename%.txt %finishfor%'    , delete the old one to get a new. 
 
 
 echo findstr /l /i /s /c:%arg1%  "%~sdp0\upload*.txt*"
 
if not defined ytt_timeout pause
cmd /k
goto :eof



























































:tasay



 start nircmdc qboxcom "%~3 %~4 %~5 %~6 %~7 %~8 %~9"  "%~nx0"

goto :eof

:touchclear
md "%~dp1"
echo: 2>"%~1"
:touch
md "%~dp1"
if not exist "%~1" echo: 2>"%~1"

goto :eof
:manglename
 set manglename=

 set "mangledpnx="
set "input=%~1"
set input
rem if defined input set "input=%input:!=_eklate%"
if defined input set "input=%input:!=_exclam_%"
if defined input set "input=%input:"=%"
if defined input set "input=%input:^=%"
rem if not exist "%input%" set manglename=&goto :eof
setlocal enabledelayedexpansion
if defined input set "input=!input:&=_!"
if defined input set "input=!input:>=_!"
if defined input set "input=!input:<=_!"
if defined input set "input=!input:|=_!"


rem   we need to subst for ","  and ";".     otherwise , %manglename%.txt - this string cannot be used in for /f   in   (%manglename%.txt )
if defined input set "input=!input:,=_!"
if defined input set "input=!input:;=_!"
if defined input set "input=!input::=_!"
if defined input set "input=!input: =_!"
if defined input set "input=!input:\=_!"
if defined input set "input=!input:/=_!"
if defined input set "input=!input:+=_!"
rem if defined input set "input=!input:-=_!"
if defined input set "input=!input:?=_!"

if defined input set input=!input:%%=!

endlocal&set "input=%input%"

set test=

                 rem    goto :mangledone


if defined input for /f "tokens=1-12 delims==*" %%a in (  "%input%"   )  do  (
setlocal enabledelayedexpansion
 set "input=%%a"
 set test=%%b
 if defined test set "input=!input!_StarOrEqu_%%b"
 
  set test=%%c
 if defined test set "input=!input!_StarOrEqu_%%c"
 
 
  set test=%%d
 if defined test set "input=!input!_StarOrEqu_%%d"
 
  set test=%%e
 if defined test set "input=!input!_StarOrEqu_%%e"
 
  set test=%%f
 if defined test set "input=!input!_StarOrEqu_%%f"
  set test=%%g
 if defined test set "input=!input!_StarOrEqu_%%g%%h%%i%%j%%k%%l"
 
 
 if defined input for /f  "delims="  %%G in  ("!input!") do  endlocal&set "input=%%G"
 
 

)


:mangledone
if defined input set "manglename=%input%"
set manglename
if defined input set "mangledpnx=%input%"
if not "%~2"=="" set "%~2=%input%"

goto :eof
:cdtt

for %%d in ("%~1") do if exist "%~1" ( 

echo %%~dd and cd "%%~dpnxd"
%%~dd&cd "%%~dpnxd"

)
goto :eof
:if %1 %2 %3 %4 %5
 
rem echo in :if %*
rem echo in :if %*|colorit blue
set ret=0
if %* set ret=1
 
set /a 3/ret 2>nul 1>nul
goto :eof

 





:findstr

rem    echo in :findstr %*

set hit=0

set input=
set comp1=
set comp2=
if "%~2"==""  echo params 2 is empty&goto :findstr_end
if "%~1"==""  echo params 1 is empty&goto :findstr_end
if not defined %1 echo %1 has empty val &goto :findstr_end


call set "input=%%%1%%"
     if not defined input <nul set/p=:FINDSTR input ERR:& set %1
     if not defined input  (
     
     (
     date /t
     time /t
     
     <nul set/p=:FINDSTR input ERR:& set %1
     ) >"%~sdp0\%~n0\cuniq_FINDSTRinputERR.txt"
     )
REM assert there is no double quote in this input , 

  for %%a in ( %*               )  do     (
call set "comp1=%%input:*%%~a=this%%"
call set "comp2=%%input:*%%~a=that%%"


call :if "%%comp1%%" neq "%%comp2%%" &&(set hit=1&goto :findstr_end)
)


:findstr_end
rem  >nul 2>nul set /a 3/hit&&echo Findstr1 %* - SUCCESS
rem >nul 2>nul set /a 3/hit||echo Findstr1 %* - FAIL

>nul 2>nul set /a 3/hit
goto :eof




 :pre_finishfor2_obsolete
 
 rem ==> temp44.txt <==
rem ^|findstr /l /i  /c:"%arg1%" /c:"==>"
  for %%b in (  "[10]" "[9]"  "[8]"  "[7]"   "[6]"   "[5]"   "[4]"   "[3]"   "[2]"   "[1]"  ""                   ) do   if not defined finishfor dir /s "%~sdp0\upload*%%~b.txt*"    >nul 2>nul  && ( 
  echo head /c/users0_b/myb/ayt/ytt_playlist/upload*%%~b.txt  /c/users0_b/myb/ayt/ytt_playlist/lists/upload*%%~b.txt /c/users0_b/myb/ayt/ytt_playlist/lists1/upload*%%~b.txt    ^|findstr /l /i   /c:"==>"
  
  
       for  /f    "delims="  %%x in  ('       head /c/users0_b/myb/ayt/ytt_playlist/upload*%%~b.txt  /c/users0_b/myb/ayt/ytt_playlist/lists/upload*%%~b.txt /c/users0_b/myb/ayt/ytt_playlist/lists1/upload*%%~b.txt    ^|findstr /l /i   /c:"=="  ') do (
     echo         x   is   %%x
     set "finishfor=%%x"
     
     
     )
     
 )
 
 
 rem ==> temp44.txt <==
  set finishfor|colorit green
 rem if defined finishfor for /f "delims=" %%a in ('echo:%finishfor%^|sed -e    "s/==^> //;s/ ^<==//;p;"   ')    do set "finishfor=%%a"
 set finishfor|colorit green
 
 goto :eof
goto :finishfor
 
  
  
 
 
 
 