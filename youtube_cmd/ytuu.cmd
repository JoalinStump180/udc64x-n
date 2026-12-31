@echo off


set yt_download_dir=V:\udc64x\youtubetemp\
set yt_download_edir=V:\udc64xb

goto :do


Purpose :






goto :eof


:help haha

        help
Usage/format :


ytuu/ytuu3 "" - list the last 40 items in  %yt_download_dir%\\__my_dlp
ytuu/ytuu3 60 - list the last 60 items in  %yt_download_dir%\\__my_dlp
 

 ytuu "" playlist - list  last 60 playlist only
 ytuu 60 playlist - list last 60 playlist only
 ytuu ""/40 mark - mark the failed download that is without .part file , if possible
 ytuu ""/40 needmark - list only the urls that cannot success fetch the yt title
 ytuu ""/40 part2 - same as 'needmark'
goto :eof
:DO
set ytuu_targetdir=%yt_download_dir%\\__my_dlp
set ytuu_targetdir
if /i "%~1"=="call"  call :%2 %3 %4 %5 %6 %7 %8 %9&goto :eof
 
if /i "%~1"=="help"  ( call heredoc %~dpnx0&goto :eof)

if /i "%~1"=="tdir"  ( call dir .\\%targettempdir%&call dir .\youtubetemp\%targettempdir%&goto :eof)
cls
echo YTUU - LIST YT-DLP 'S UNFINISHED DOWNLOADS : 
set ytuu_targetdir=%yt_download_dir%\\__my_dlp
set ytuu_targetdir
echo;
echo;
set cc=0
for /f "delims=" %%a in ('dir /d  /od /b /ad %ytuu_targetdir%') do set /a cc+=1
set arg1=%~1
set arg2=%~2
if not defined arg1 set arg1=15
set /a dd=arg1



set skipfor=

if dd gtr 0 set skipfor=skip=%dd%
if defined arg2 set skipfor=





if /i "playlist"=="%~2"   (



call :justplaylist   
for /d %%a in (%yt_download_edir%\*.*) do set yt_download_Dir=%%a&(set yt_download_Dir|colorit green)&call :justplaylist   


)&goto :eof





echo type %~sdpn0_allin2.txt |colorit





 call :allin2 %*  &goto :eof
rem for /d %%a in (%yt_download_edir%\*.*) do set ytuu_targetdir=%%a\__my_dlp&(set ytuu_targetdir|colorit green)&call :allin2 %*    
 
 
 
 
 
 
rem         |tocolor_find "\(playlist\| [0-9]\{4\} \)"
rem type %~sdpn0_allin2.txt 
rem type %~sdpn0_allin2.txt |tocolor_find "\(playlist\| [0-9]\{4\} \)"
echo ytuu help - see help. 
goto :eof




:allin2
echo in :allin2 %*
set dd

if /i "%~2"=="needmark" goto  :for1_end
if /i "%~2"=="part2" goto  :for1_end
for /f " delims=" %%a in ('dir /d  /o-d /b /ad %ytuu_targetdir%\*%~2*') do if not exist "%ytuu_targetdir%\%%a\done.raddr.txt" ( 
        >nul 2>nul set /a 3/dd||goto  :for1_end
        
        set dispcc=0
        if exist "%ytuu_targetdir%\%%a\*.mp4*"  set dispcc=1
        if exist "%ytuu_targetdir%\%%a\*.vtt*"  set dispcc=1
        
        
        
        
        
        
        
        
        
        
        
         >nul 2>nul set  /a 3/dispcc&& (
          
          set sumsize=0
          set ss=
                      for %%e in ("%ytuu_targetdir%\%%a\*.mp4*"  "%ytuu_targetdir%\%%a\*.vtt*"  "%ytuu_targetdir%\%%a\*.txt*"   ) do if /i "%%~ne" neq "raddr"  if /i "%%~ne" neq "raddr-playlist"  if /i "%%~ne" neq "ytcmdlineadd"  if /i "%%~ne" neq "done.raddr"  if /i "%%~ne" neq "raddr" (
                    set ss=%%~ze
                    if not defined ss set ss=0
                    set /a sumsize+=ss/1024/1024
                              
                    )
          set /a sumsize+=1000000
           call set sumsize=%%sumsize%%
           
           
           rem for big dir ,say 2000 files, this   loop cost some time. ----put this loop in an call , might save some time . 
                        set seen=&for %%b in  ("%ytuu_targetdir%\%%a\*.mp4*"   "%ytuu_targetdir%\%%a\*.vtt*"  "%ytuu_targetdir%\%%a\*.description"  ) do  if not defined seen (    
                        
                        rem set raddr=  to empty , is in case of raddr.txt is not exist, set /p raddr=<%ytuu_targetdir%\%%~snxa\raddr.txt will not exec
                        set raddr=
                       
                    if exist "%ytuu_targetdir%\%%~snxa\raddr.txt"  set /p raddr=<%ytuu_targetdir%\%%~snxa\raddr.txt
                    if not exist "%ytuu_targetdir%\%%~snxa\raddr.txt"   1>&2 echo NOT exist: "%ytuu_targetdir%\%%~snxa\raddr.txt"   
                        
                        for /f "tokens=*    delims=rand" %%c in ("%%a")  do   call set raddr=     %%c       %%raddr%%
                        set raddr
                            <nul call set/p=;       %%sumsize%%  %%~tb &echo:%%a--- %%b
                            
                            
                            set seen=1
                            
                            
                            )


        set /a dd-=1
        ) 
        rem end set /a 3/dispcc
)
 
 

 
 
 :part2_
 :for1_end
 echo in :for1_end %*|colorit
 
echo:
echo:
echo:
set /a dd=arg1
set dd
 
for /f " delims=" %%a in ('dir /d  /o-d /b /ad %ytuu_targetdir%\**') do if exist  "%ytuu_targetdir%\%%~snxa\raddr.txt" (
              >nul 2>nul set /a 3/dd||goto :for2_end
              
              
           
              
              
              
               findstr /l /i /c:ytmarktitle %ytuu_targetdir%\%%~snxa\raddr*.txt||  if not exist "%ytuu_targetdir%\%%a\*.mp4*"   if not exist "%ytuu_targetdir%\%%a\*.vtt*"     if not exist "%ytuu_targetdir%\%%a\*.description"  (
                set seen=
                    for /f "delims="  %%b in ( %ytuu_targetdir%\%%~snxa\raddr.txt) do ( 
                    
                          if exist "%ytuu_targetdir%\%%a\time.txt"  (
                          for /f "delims="  %%t in ( %ytuu_targetdir%\%%~snxa\time.txt) do  if not defined seen (echo %%t %%a--- %%b&set seen=1)
                          ) else  (  
                          for     %%u in ( "%ytuu_targetdir%\%%~snxa\raddr.txt") do              if not defined seen (echo 3rdsite - %%~tu %%a--- %%b&set seen=1)
                          )
                        
                        
                    )
                       rem end of first 'for -if-for'
                          set seen_ytmarktitle=
                          set ytcurl=
                          set chooseline=1
                          rem echo  findstr /l /i c:ytmarktitle %ytuu_targetdir%\%%~snxa\raddr*.txt
                          rem findstr /l /i /c:ytmarktitle %ytuu_targetdir%\%%~snxa\raddr*.txt||
                           for /f "tokens=1* delims=="  %%b in ( %ytuu_targetdir%\%%~snxa\raddr.txt) do   set "ytcurl=%%b=%%c"&set /a chooseline-=1 &  (
                         
						    rem echo set ytcurl
						    rem set ytcurl
						    
                        rem ---keep in mind that there are multiple raddr.txt/s  and each raddr.txt has multiple lines;  ytmarktitle is its last line£¬  so >nul 2>nul set /a 3/chooseline's echo will be in the front of             if "%%b"=="ytmarktitle" 's echo 
                          if "%%b"=="ytmarktitle" echo:                  title:%%c&set seen_ytmarktitle=1
                             >nul 2>nul set /a 3/chooseline||  echo  ' yt-dlp --skip-download --print "%%(original_url)s;; %%(playlist_uploader)s %%(playlist_uploader_id)s %%(playlist_title)s %%(uploader).13s %%(uploader_id)s  ---- [%%(id)s][%%(upload_date)s] %%(title)s"  --flat-playlist   %%b=%%c'
                          
                          
                         
						  
						  
						  
                       
                             
                              >nul 2>nul set /a 3/chooseline||  if "%~2"=="mark" if not defined seen_ytmarktitle (
                           if not defined ytcurl echo Assert : yturl should be defined in %ytuu_targetdir%\%%~snxa\raddr.txt|colorit
                            if defined ytcurl echo yt-dlp grabbing title for %ytuu_targetdir%\%%~snxa\raddr.txt
                            
                            
                            
                            
                            
                            
                            
                             if defined ytcurl set marktemptitle=&for   /f "delims="  %%A in  (     ' yt-dlp --skip-download --print "%%(original_url)S;; %%(playlist_uploader)S %%(playlist_uploader_id)S %%(playlist_title)S %%(uploader).13S %%(uploader_id)S  ---- [%%(id)S][%%(upload_date)S] %%(title)S" --flat-playlist   %%b=%%c') do (
                           
                           set marktemptitle=%%A
                            set marktemptitle
                            
                           call echo set marktemptitle into "%ytuu_targetdir%\%%~snxa\%%A.description"|colorit green
                            rem call echo: 2>>"%ytuu_targetdir%\%%~snxa\%%A.description"
                            echo: 2>>"%ytuu_targetdir%\%%~snxa\%%A.description"
                           
                           
                           
                           
                           rem marktemptitle is like this :https://www.youtube.com/shorts/sdsdfsgsdg;; NA NA NA ÖÐ‡øÓ› @user-zhongguoji  ---- [HUo9T2ESffw][20260315] blach .MP4
                           if not exist "%ytuu_targetdir%\%%~snxa\%%A.description" echo     NOdesc: "%ytuu_targetdir%\%%~snxa\%%A.description"
                           if   exist "%ytuu_targetdir%\%%~snxa\%%A.description" echo EXIST desc: "%ytuu_targetdir%\%%~snxa\%%A.description"  
                              echo ytmarktitle=%%A>>%ytuu_targetdir%\%%~snxa\raddr.txt
                            rem call echo ytmarktitle=%%marktemptitle%%>>%ytuu_targetdir%\%%~snxa\raddr.txt
                           
                           )
 
                             )
                             rem end if 

                            )
                            rem end inner for


              ) else (

set dummy=


              )
                          set /a dd-=1
                          
                          rem for /l %%E in (1 1 5)  do echo:
                          set dd
)                          
                rem tb is raddr 's datetime,  a is randno ,  b is raddr.txt 's first line text
 
 
 :for2_end
 echo in :for2_end|colorit 
 :dispname
 
 
 
set /a dd=3
set dothis=
for /f " delims=" %%a in ('dir /d  /o-d /b /ad %ytuu_targetdir%\*%~2*    ') do if not exist "%ytuu_targetdir%\%%a\*.mp4*"   if not exist "%ytuu_targetdir%\%%a\*.vtt*" if exist %ytuu_targetdir%\%%~snxa\printname.txt  for /f "delims="  %%y in (%ytuu_targetdir%\%%~snxa\printname.txt ) do (

 
 
 echo  alreadyDIR:%%a , name is %%y
 
 
 
 
                          set /a dd-=1
 
 
 
 )
 
 
 
 
 
 
  :for3_end
 
echo:
echo:Some dir size might not be normal , due to long file names, 
 

goto :eof


:printname
call mycon309
set /a dd=3
set dothis=
for /f " delims=" %%a in ('dir /d  /o-d /b /ad %ytuu_targetdir%\*%~2*    ') do if not exist "%ytuu_targetdir%\%%a\*.mp4*"   if not exist "%ytuu_targetdir%\%%a\*.vtt*" (

set dothis=
  for %%y in ("%ytuu_targetdir%\%%~snxa\printname.txt") do if "%%~zy"=="0" set dothis=1
if not exist "%ytuu_targetdir%\%%~snxa\printname.txt" set dothis=1

       if defined dothis if   exist "%ytuu_targetdir%\%%~snxa\raddr.txt"  (
                    >nul 2>nul set /a 3/dd||goto eof
                     
                     set/p url=<"%ytuu_targetdir%\%%~snxa\raddr.txt"
                     if not defined url goto eof
                    call echo DIR:%%a , url is %%url%%
       
       



       
                                
                     call yt-dlp --skip-download --print "%%(uploader)s --- %%(title)s .[][%%(original_url)s]"  --  %%url%%  |tee "%ytuu_targetdir%\%%~snxa\printname.txt"
                    type  "%ytuu_targetdir%\%%~snxa\printname.txt"
                    rem if exist "%ytuu_targetdir%\%%~snxa\printname.txt" set seen=1
                                     
       
                                set /a dd-=1
       
       
       
       )
       
)  





goto eof



:printname2
call mycon309
set /a dd=arg1
for /f " delims=" %%a in ('dir /d  /o-d /b /ad %ytuu_targetdir%\*%~2*    ') do (
              >nul 2>nul set /a 3/dd||goto :for3_end
              rem if not exist "%ytuu_targetdir%\%%a\*.mp4*"   if not exist "%ytuu_targetdir%\%%a\*.vtt*"  
               set seen=&                      for    %%b in ( %ytuu_targetdir%\%%~snxa\*.txt) do if /i not "%%~nb"=="raddr"  if /i not "%%~nb"=="done.raddr"  if /i not "%%~nb"=="time"  if /i not "%%~nb"=="sorttemp"  if /i not "%%~nb"=="sorttemp2"  if /i not "%%~nb"=="sorttemp3"  if /i not "%%~nb"=="ytcmdlineadd" (
                
                echo set seen=1:%%b
 
 



 
                          
              )                          
              if not defined seen call ytdlp
 
                          set /a dd-=1
 
 
 
 )
 






goto eof



:justplaylist
echo in :justplaylist %*



set cdtemp=%cd%
set cdtemp
set ytuu_targetdir
call cdtt %ytuu_targetdir%||(echo targetdir %ytuu_targetdir% not exist &goto :eof)
echo cd is %cd%


call setclear vecdir



for /f "tokens=1,2* delims=:"      %%a in ('findstr  /i /l /c:playlist   /s  %yt_download_dir%\youtubetemp\raddr.txt') do   for %%d in (    "%%a:%%b") do if not exist  "%%~dpnd-playlist.txt" (

echo WILL COPY /y "%%~d"  "%%~dpnd-playlist.txt"
copy /y "%%~d"  "%%~dpnd-playlist.txt"
)


set clorfile='dir_s %yt_download_dir%\   raddr-playlist.txt  '
set clorfile|colorit


rem ^|findstr /v /l /i /c:my_dlp
      for /f "tokens=1,2* delims= " %%a in (%clorfile%) do (
      echo:
           rem if exist "%%~dpa\raddr-playlist.txt"
            for /f "delims=" %%e in (%%~sc) do set listtitle=%%e
            
                  rem if defined listtitle call echo "%%listtitle%%"&set seen=1
                  set seen=
                   for %%e in  ("%%~sdpc\*.mp4*"   "%%~sdpc\*.vtt*"  ) do  if not defined seen (      
                   
                            echo:                               dURL:%%e;
                    call echo:                                dTITLE:  %%listtitle%%
                    set seen=1
                  
                  )
      
      )
echo:
echo:
echo:
echo:



goto :eof



:justplaylist_MORE
echo in :justplaylist_MORE %*|colorit
rem for /f   "tokens=1* delims=.\:" %%a in ('   findstr  /i /c:playlist  /c:@  /s                      .\raddr.txt') do  if not defined vecdir[%%a] (


for /f   "tokens=1* delims=.\:" %%a in ('   findstr  /i /c:playlist  /c:@  /s                      .\raddr.txt') do  if not defined vecdir[%%a] (
        
                  set dispcc=0
                  set dispbb=
                  for /f  "delims="  %%x in (%ytuu_targetdir%\%%a\raddr.txt) do if not defined dispbb set dispbb=1&echo:                        %%x 
                  
        if exist "%ytuu_targetdir%\%%a\*.mp4*"  set dispcc=1
        if exist "%ytuu_targetdir%\%%a\*.vtt*"  set dispcc=1
        
      
        

rem call echo %ytuu_targetdir%\%%a:             %%b             dispcc=%%dispcc%%
         
 
         >nul 2>nul set  /a 3/dispcc&& (
          
                  set sumsize=0
                  set ss=
                  for %%e in ("%ytuu_targetdir%\%%a\*.mp4*"  "%ytuu_targetdir%\%%a\*.vtt*"     ) do (
                  set ss=%%~ze
                  if not defined ss set ss=0
                  set /a sumsize+=ss/1024/1024
                            
                  )
                  set /a sumsize+=1000000
                   call set sumsize=%%sumsize%%
                   rem set sumsize
                   
                    <nul call set/p=;       %%sumsize%% %%a---    
                   
                  set seen=
                  if exist "%ytuu_targetdir%\%%a\raddr-playlist.txt" for /f "delims=" %%e in (%ytuu_targetdir%\%%a\raddr-playlist.txt) do set listtitle=%%e
                  rem if defined listtitle call echo "%%listtitle%%"&set seen=1
                   for %%e in  ("%ytuu_targetdir%\%%a\*.mp4*"   "%ytuu_targetdir%\%%a\*.vtt*"  ) do  if not defined seen (      
                   
                    echo: URL:%%e;
                    call echo:                                TITLE:  %%listtitle%%
                    set seen=1
                  
                  )
                  
          )
          set vecdir[%%a]=1

echo:
)

echo:
echo:
echo:
              call setclear vecdir
          for /f   "tokens=1* delims=.\:" %%a in ('   findstr  /i /c:playlist  /c:@  /s                      .\raddr.txt') do  if not defined vecdir[%%a] (
        
                   
        if not exist "%ytuu_targetdir%\%%a\*.mp4*"           if not exist "%ytuu_targetdir%\%%a\*.vtt*"  echo:%%a   %%b
               
               
               set vecdir[%%a]=1
        )
 



call cdtt "%cdtemp%"
goto :eof
 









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
if defined input set "input=%input:!=_eklate%"
rem if not exist "%input%" set manglename=&goto :eof
setlocal enabledelayedexpansion
if defined input set "input=!input:&=_!"
if defined input set "input=!input:>=_!"
if defined input set "input=!input:<=_!"
if defined input set "input=!input:|=_!"


if defined input set "input=!input:;=_!"
if defined input set "input=!input::=_!"
if defined input set "input=!input: =_!"
if defined input set "input=!input:\=_!"
if defined input set "input=!input:/=_!"
if defined input set "input=!input:+=_!"
if defined input set "input=!input:-=_!"
if defined input set "input=!input:?=_!"

if defined input set input=!input:%%=!

endlocal&set "input=%input%"

set test=

                 rem    goto :mangledone


if defined input for /f "tokens=1-12 delims==*" %%a in (  "%input%"   )  do  (
setlocal enabledelayedexpansion
 set "input=%%a"
 set test=%%b
 if defined test set "input=!input!_Star_%%b"
 
  set test=%%c
 if defined test set "input=!input!_Star_%%c"
 
 
  set test=%%d
 if defined test set "input=!input!_Star_%%d"
 
  set test=%%e
 if defined test set "input=!input!_Star_%%e"
 
  set test=%%f
 if defined test set "input=!input!_Star_%%f"
  set test=%%g
 if defined test set "input=!input!_Star_%%g%%h%%i%%j%%k%%l"
 
 
 if defined input for /f  "delims="  %%G in  ("!input!") do  endlocal&set "input=%%G"
 
 

)


:mangledone
if defined input set "manglename=%input%"

if defined input set "mangledpnx=%input%"


goto :eof
:cdtt

for %%d in ("%~1") do if exist "%~1" ( 

echo %%~dd and cd "%%~dpnxd"
%%~dd&cd "%%~dpnxd"

)
goto :eof
:if %1 %2 %3 %4 %5

set ret=0
if %* set ret=1

set /a 3/ret 2>nul 1>nul
goto :eof

goto :eof
goto :eof