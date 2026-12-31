  reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" /v proxyserver
  reg query "HKCU\Software\Microsoft\Windows\CurrentVersion\Internet Settings" /v ProxyEnable|findstr /l /i /c:0x1&&call pxy on
  goto :start


  TODO :  when youtube.cmd fail to download, even for the .description ,   and u r in the cmd.exe now , add an command line:  youtube markthis :  
  ----using this we add an .desc into the current targettempdir. 



:start
  echo off
  set mycongrp1=nul
  
  set yt_download_dir=v:\udc64x
  set yt__default_tasks=mp4 desc srt already 
  set yt__default_tasks2=jpg
  rem set yt_tasks2=    nosub nosubs myresult_srt myresult_mp4  m6 m7


  set ytflags= mpl  clipmessage call file url_original url_nocall nohead url_original_nofirst    raddr-playlist  forcealready m1_override                     mp4 srt desc markthis  resume r force mark     audioonly   jpg jpgonly m6 m7 m8 m9 m2 m5  m10 m11 m12 m13 m14 m15 m16  comments sim list skip            
  
  for %%a in (%date:/=%) do (
    set  test=%%a
    set /a testn=%%a
    call :if "%%test%%" equ "%%testn%%" &&set mydate=%%a
  )
  rem set mydate=%date:~0,4%%date:~5,2%%date:~8,2%
  
  
 
  
  if not exist %yt_download_dir%\youtubetemp\%mydate% md %yt_download_dir%\youtubetemp\%mydate%
 
 

  echo %*|grep "\bcomments\b" &&(set comments=1)||set comments=
  echo %*|grep "\bskip\b" &&(set skip=1)||set skip=
  echo %*|grep "\bjpg\b" &&(set jpg=1)||set jpg=
  rem  --- or do all these in this order :   modify :yturl to emulate grep (dont forget ':yturl_rem_5')   ; and  call :yturl must before call :work (call :m1m7), because in m1m7 the switches (desc ,srt , comments are used. )   . :url_original and :iniparams is always the very first routines to call. 

 
 
  for %%a in (%yt__default_tasks%) do 2>nul set /a 3/%%a||set %%a=
  if exist %yt_download_dir%\jpg for %%a in (%yt__default_tasks% ) do set %%a=
  if exist %yt_download_dir%\jpg set jpg=1&set forcedownload=1&set desc=0&set srt=0&set mp4=0

  rem for %%a in (%yt__default_tasks%   ) do set %%a

 
 
  goto :ytbegin



  TODOs:
  findstr  /i /r /v  /c:"\.f[0-9][0-9][0-9]\."  /c:"\.temp\."    --->
  
  grep -vi  "\(\.f[-0-9a-z]\{3,7\}\.\)\|\(\.temp\.\)   








  set inst=0
  for /f  "delims=" %%a in    ('tasklist /fi  "imagename eq yt-dlp*"') do set /a inst+=1




  rem magic strings for test:   "Ohk986VcUDU"
:ytbegin
  @ 



  if "%~1"=="backup" echo copy %~sdpnx0 %~sdpnx0.backup
  if "%~1"=="backup"  ( 
    copy %~sdpnx0.backup %~sdpnx0.backup2
    copy %~sdpnx0 %~sdpnx0.backup
    goto :eof1

  )
  set ytdatetime=%date%,%time%
  
  set myaddr=%ytdatetime%, ,%*,         
  echo:%myaddr%>>"%~dpn0_history_log1.txt"
  set m1=1
  set m3=1
  set m4=1
 
  rem default try routines for download a single video
 

 
 
  if not defined m (
    set m=  m1    m1  m4 m3   
 
  
  )
  if not defined n set n=2
  if not defined sites_1 set sites_1= bang  bilibili hamster flix  upornia eporner xvid youjizz youporn tnaflix
  if not defined sites_2 set sites_2=/c:"xvideos.com"
 
  set myecho=

  set yt_download_dir=v:\udc64x
  set no_alreadydown_check=
  if exist %yt_download_dir%\youtubetemp\forcedownload set forcedownload=1   
  rem &set no_alreadydown_check=1
  set win_username=sun
  if not defined  yt_download_dir set yt_download_dir=v:\udc64x
  if not exist "%yt_download_dir%\youtubetemp" md "%yt_download_dir%\youtubetemp" 
  set yaddr_detect_tok=
  rem echo set forcedownload to empty 
  rem set forcedownload=
  if exist %yt_download_sdir%\yt_force set forcedownload=1
 


  title yt_downloading:youtube.cmd:%*
  chcp 65001 >nul 2>nul
     
     
  if /i "%~1"=="callraw"  (
      
     
    if not defined resolution set resolution=360
    rem if no targettempdir and no yturl
     
    rem call :find4
   
    set mancall=1
    echo callRAW :%2 %3 %4 %5 %6 
    call :%2 %3 %4 %5 %6    &&set ret=1||set ret=0
    set targettempdir|colorit green
    echo CALL END%colorcmd2% green
    goto :eof1
  ) else set mancall=
  call    :yturladd_trim
     
  goto :yt_ini
    
   
:yturladd_trim
  
  set last=
  rem set default=  -N 1   --sleep-subtitles 3  
  
  if defined skip set skip=--skip-download
  set default=  %skip%  -N 1   --sleep-subtitles 3
   
  2>nul  set yturladd|findstr /l /c:"%default%"  >nul ||set yturladd=%default% %yturladd%
  for %%a in (%yturladd%) do set "last=%%~a"
  rem set yturladd=%default%
  if "%last%"=="3" set yturladd=%default%
  if "%last%"=="6" set yturladd=%default%
  if "%last%"=="7" set yturladd=%default%
  if "%last%"=="13" set yturladd=%default%
  if "%last%"=="17" set yturladd=%default%
 
  rem as long as you customized yturladd does not end with token "3"  , this is ok: 
  if  not "%last%"=="1"    if  not "%last%"=="2"   if  not "%last%"=="3"  if  not "%last%"=="6" if  not "%last%"=="7" if  not "%last%"=="13"  if  not "%last%"=="17" (
  
  
    for %%a in ("%default%") do    call set yturladd=%%yturladd:*%%~a=%%~a%%
  
  
  )
 
  goto :eof
   
   
:yt_ini
  set yt_starttime=%time%
  rem echo:F
  echo:---------------YOUTUBE.CMD ------------------------
  rem echo:%* 

  rem set yturladd= --write-description --write-thumbnail 
 
 
  rem set yturladd
 
 
 
  set echo=set dummy=
  set "colorcmd=&set dummy="
  rem colorcmd2   for :do_move_1 and end :   yturl  , yt_cfail
    
    
    
  set "colorcmd2=|colorit  lightgreen final"
  rem colorcmd3   for :m_common
  set "colorcmd3=|colorit white lightblue"
   
  for %%a in (1 4 5 6 7 8 9) do set "colorcmd%%a=&set dummy="
 
   
   
   
  set urltest=%*
  set urltest|findstr /l /c:"("  /c:")"        && (echo "(" and ")" in command line , is not supported !|colorit&goto :eof)
  title yt_downloading:youtube.cmd:%*
   
  if defined sim2 echo: 2>%~sdpn0_old.txt
  if defined sim2 for /f "tokens=1* delims==" %%a in ( 'set^|findstr /l /v /c:Path' ) do echo:[%%a=%%b]>>%~sdpn0_old.txt
   
  set youtube.cmd=1
  rem call mycondaprepare >nul
  set yt_finish=0
  set yt_dm_del_gacc=0
  set yt_this_domove=&set yt_dm_enter_size=0

  set fail=
  set yt_cfail=
  set yt_cprefix=
  if /i "%~1" neq "call" call cdtt %yt_download_dir%

  rem set yturl=%*&(  if not defined yturl call :ytblah&goto :eof)&  set yturl=
  rem 2>nul >nul call  :title %*
  
 
  goto :do
  TODO:   use some wscript.exe script to read clipboard's content , to parse out the text of the hyperlink , 
  
  :1 in 1 rule of cmd.exe
  
  
  
          
          in context that might never involve brace or in the very beginning of your .cmd , subst the ( and ) into nothing -  or just remember it yourself : never pass any ( and ) as  args
          in context that might involve brace , subst the "  into nothing
          if  a var contains ^ , never use call set on %var%
          
           after these , prepare 2 var : url_nocall  for 'yourcmd call yourroutine' function , 
                                                             url_original  or cmd_nodoublequotes for further process. 
                                                             url_original  : you can following this rule : never use , and ; in your args , use other chars as separators instead , 
                                                             url_original  : in case you want to double-quote each item of url_original again :use : "%url_original::=" "%"
                                                             
          
          make sure just using 1 vararg in the last pos of your commandline . 
          
         parse for switches :  use the httphash.cmd 's format , or use :
         
         
                  :parse_toks
                   if not defined yturl set /a 1/0&goto :eof         or use   : set "ctestswitch=%yturl:*switch1=%"
                   set have_switch1=
                   if "%yturl:*switch1=%" neq "%yturl%"  set have_switch1=1
                   set "switch1_val=%yturl:*switch1:=%"
                    and now switch1_val might be in this form :   '5,   following part of yturl'
                   
                   if not defined yturl set /a 1/0&goto :eof
                   pass other switches.....
                   
                   if            goto :parse_toks
  
  goto :eof
  
  :help
   :ytblah
     yt-dlp  - youtube downloader .
     command format : 
   youtube/yt/ytt/yttt   [optional:  call mpl ]  [optional:  force/srtonly/jpgonly/audioonly/nosubs ]      [youtubevideo url/youtubeplaylist url/3rd video site url/yttplaylist.txt]
   
   ytuu - check unfinished download , will list   ids from 5000, 4999, 4998 .....
   ytuu help -  help for ytuu command
   youtube r - force download current url in var: yturl
   youtube r    4999 4998 - resume unfinished  download in   4999 4998 ... etc. 
   
   yt-dlp download the storyboard/storyline multi-thumbnail in 1: 
yt-dlp -f sb0 --keep-fragments  https://www.youtube.com/watch?v=xxA-lgw4LLg
 




goto :eof
:help2


   other useful command : 
   yttplaylist  [optional:  force ] youtubeplaylist url - dump the list of videos of that youtube playlist url to  C:\users0_b\myb\ayt\ytt_playlist\list2\
              with filename : upload_playlist_ID_xxx [1] ...[2].txt
              with the format like this : 
            "%%(original_url)s;     %%(playlist_uploader)s %%(playlist_uploader_id)s %%(playlist_title)s  %%(uploader).13s %%(uploader_id)s  ---- [%%(id)s] %%(title)s  " 
   
   or just use command line: 
   yt-dlp   [optional: --sub-lang ,en,zh-cn,zh-hant,zh    --write-subs    --write-auto-subs ]    -f  "bv*[height<=360]+ba"  --no-mtime       -o "targettempdir\%(uploader).44s%(uploader_id)s ---[%(upload_date)s][ %(id)s ]--- %(title).82s [360][m1].mp4"        --write-description -N 1   --sleep-subtitles 3     [optional:  -I 3:7 ]     $ytvideourl/ytplaylist url$ 
   
   other adjustable switches:
        default try routines for download a single video - to override them , use command line  ' set ____=1 ' to make them defined to your user custom val. 
 clipmessage call file url_original url_nocall  url_original_nofirst 
resume r force mark srt srtonly audioonly mp4only nosubs nosub jpgonly m6 m7 m8 m9 m2 m5
raddr-playlist
 
    set yt_From_resume=1   to  disable resolution for special sites
      if not defined m set m= m3  m4 m3 m4  m1 
    if not defined n set n=2
   if not defined sites_1 set sites_1= bang  bilibili hamster flix  upornia eporner
  if not defined sites_2 set sites_2=/c:"xvideos.com"
   
   note:
   1.  if there is env var prefixed with "$" char , say $path ,  in the -o switch ,   yt-dlp will expand it to its val .
   
   
         
         2.  after command line :   youtube call mpl safasdf "asdfsafsadf"

      urltest=call mpl safasdf "asdfsafsadf"
      url_nocall=mpl safasdf "asdfsafsadf"
      url_nocall_nofirst=safasdf "asdfsafsadf"
      url_original=call mpl safasdf asdfsafsadf
   
   
   goto :eof
  
  
 
 :help1
   :blah1
       
     
              
              echo find1 - manually find
              echo find2 - yaddr_detect_alreadydown
                echo find3 - yaddr_detect_duplicate
                echo find4 - :yt_detect_resume
       
              
             echo;       
              echo;      TO download only part of a video : --download-sections have no meaning , --- there is no way to download part of a video
             echo;        only approach will be : yt-dlp --get-url to print the audio /video http url , and use another downloader to down a part - e.g. from beginning. 
             echo:                  if you only download the /unfinished/ head part of the video     and try using ffmpeg to merge them: 
             echo         ffmpeg -i video.mp4.part -i audio.m4a.part -c copy merged_output.mp4   -- how to control the payload length of video and audio and control the whole result 's length of time ?

 
 
echo            ffmpeg -i video.mp4.part -i audio.m4a.part -ss 00:00:00 -t 00:02:00 -c copy trimmed_video.mp4 -ss 00:00:00 -t 00:02:00 -c copy trimmed_audio.m4a
echo          Explanation:
echo         -ss 00:00:00: Start from the beginning of the video/audio.
echo           -t 00:02:00: Duration of 2 minutes for both video and audio.



goto :eof
:ythelp3

    using outer commands :
colorit:   findstr, cmdcolor, sed
fi:findstr
forwild2
    heredoc
movelabel.cmd
mycondaprepare
tempsize



windows shortcuts bak:


yt-dlp --dump-json <video_URL> | jq '.upload_date'
You can use yt-dlp -o "%(upload_date>%Y-%m-%d)s %(title)+.100U [%(id)s]"  and also %(playlist_id)s $VIDEOLINK .

           C:\Users\%win_username%\AppData\Roaming\Microsoft\Windows\Start Menu\Programs recommend:
           yt2.lnk
           command line:
          C:\Windows\System32\cmd.exe /c start /low /min C:\users0_b\myb\ayt\yt2.cmd



        Quicklaunch Bar recommend:
        jieping
        C:\Windows\System32\cmd.exe /c "start /min testshot.cmd"

        double-click downloader for chrome
        d-click-image\this\%title%___%pagepath%

        Cancel the suspend
        C:\Windows\System32\cmd.exe /c "call psshutdown.exe -a&call ta k off&timeout /t 12"

        Suspend 2
        C:\Windows\System32\cmd.exe /k "ta k off&echo to cancel shutdown,just close this window&timeout /t 23&&psshutdown -d -t 2"

        Suspend 2 - holdon
        C:\Windows\System32\cmd.exe /c "call holdon 1"

        backup an youtube video page text to a file , and change file name to the title , 
        C:\Windows\System32\cmd.exe /c "C:\users0\my1\nircmdc.exe clipboard writefile v:\your_desktop_dir\out\outclipren\output.txt&call timeout /t 3&call C:\users0_b\myb\clipren.bat >nul"
        C:\Windows\System32\cmd.exe /c "C:\users0\my1\nircmdc.exe clipboard writefile %yt_download_dir%\out\outclipren\output.txt&call timeout /t 0&call C:\users0_b\myb\clipren.cmd >nul"

        make a title 
        C:\Windows\System32\wscript.exe C:\users0_b\myb\clipren.vbs

yt-dlp switches bak ;
				--list-subs - list all the subs available, 
        --download-sections "*1:00-2:30"

              --write-info-json
              Write video metadata to a .info.json file (this may contain personal information)
              --no-write-info-json
              Do not write video metadata (default)
              --write-playlist-metafiles
              Write playlist metadata in addition to the video metadata when using --write-info-json, --write-description etc. (default)
              --no-write-playlist-metafiles
              Do not write playlist metadata when using --write-info-json, --write-description etc.
              --clean-info-json
              Remove some internal metadata such as filenames from the infojson (default)
              --no-clean-info-json
              Write all fields to the infojson
              --write-comments

goto :eof















:m1m7
 
 
  set chcpcode=0
 
  if /i "%~1"=="clear"  for  /l %%a in (1 1 22) do set m%%a_url=
  if /i "%~1"=="clear"  for  /l %%a in (1 1 22) do set m%%a_url
  if /i "%~1"=="clear"  goto :eof


 
  for /l %%a in (1 1 10    ) do set m%%a_url=


  for %%a in ( yturl  yaddr    resolution  targettempdir) do if not defined %%a (

    echo set %%a to placeholder:        set %%a=$%%a$ >%mycongrp1%
    rem %colorcmd2%
  )
 
 
 
 
  for %%a in ( yturl  yaddr    resolution  targettempdir) do if not defined %%a (

 
    set %%a=$%%a$
  )
  
  if not defined -o set -o=-o
 
  if not defined nosubs set sublang=  --sub-lang %lang%   --write-auto-subs
  if defined nosubs set sublang=--no-write-subs
  if defined nosub set sublang=--no-write-subs
 
 
  rem [vcodec^=avc][ext=mp4] 
  set yt_desclength=100s
  rem  set yt_titlelength=52s
  set yt_titlelength=58s
  rem  set yt_uploader_len=20s
  set yt_uploader_len=26s
   

  rem if defined jpg set yturladd= --write-thumbnail %yturladd%
 

  rem if you only want to use the "set mp4=1" only , set srt and desc to none , and use :
  rem   set yturladd|findstr /l /i /c:--write-description  ||set yturladd= -write-description  %yturladd%
  rem   set yturladd|findstr /l /i /c:--sub-lang  ||set yturladd=%sublang% --write-subs    %yturladd%
  set yt_zz_suffix=
  
  set "yt_out_file=%targettempdir%\%yttsprefix%%%(uploader).%yt_uploader_len%%%(uploader_id).%yt_uploader_len% ---[%%(upload_date)s][ %%(id)s ][%resolution%]--- %%(title).%yt_titlelength%%postfix_ad%%yt_zz_suffix%%yttspostfix%"
  
  
  set "yt_out_desc=%targettempdir%\%yttsprefix%%%(uploader).%yt_uploader_len%%%(uploader_id)s ---[%%(upload_date)s][ %%(id)s ][%resolution%]--- %%(title).%yt_desclength%%postfix_ad%%yt_zz_suffix%%yttspostfix%"
  
  set m0_desc_cmd=yt-dlp  --no-overwrites     --write-description  --skip-download           %-o% "%yt_out_desc%[m1].mp4"        %yturladd%    
  set m0_desc=%m0_desc_cmd%    %yturl% 
  if defined yt_playlist set m0_desc=%m0_desc_cmd%  --download-archive %targettempdir%\playlist-archive-desc.txt    %yturl% 
    
  
  
   
  if defined list set list=--list-subs
  
  set m0_cmd=yt-dlp  --no-overwrites %list%      %sublang%   --write-subs  --skip-download           %-o% "%yt_out_file%[m1].mp4"        %yturladd%     
  set m0_url=%m0_cmd%    %yturl% 
  if defined yt_playlist set m0_url=%m0_cmd%  --download-archive %targettempdir%\playlist-archive-srt.txt  %yturl% 
    
    
    
    
    
    
  set m0_comments_cmd=yt-dlp --write-comments  --skip-download           %-o% "%yt_out_file%[m1].mp4"        %yturladd%     
  set m0_comments=%m0_comments_cmd%    %yturl% 
    
  set m0_srt1=yt-dlp        --sub-lang zh-hans,zh-hant,zh   --write-subs  --skip-download           %-o% "%yt_out_file%[m1].mp4"        %yturladd%    %yturl% 
  set m0_srt2=
  set m0_srt3=
    
  set m1_cmd=yt-dlp                         -f  "bv*[height<=%resolution%]+ba"  --no-mtime       %-o% "%yt_out_file%[m1].mp4"        %yturladd%    
  if defined comments set comments=--write-comments
  set m1_url=%m1_cmd%  %comments%  %yturl% 
  if defined yt_playlist  set m1_url=%m1_cmd%  %comments%   --download-archive %targettempdir%\playlist-archive-mp4.txt  %yturl% 
  
  
  
  set m2_cmd=yt-dlp  --sub-lang en      -f "bv*[height<=500]+ba"   %-o% "%yt_out_file%[m2].mp4"           %yturladd%   
  set m2_url=%m2_cmd%   %comments%      %yturl% 
  
  set m3_cmd=yt-dlp                           -f "bv*[height<=%resolution%]+ba"  --no-mtime     %-o% "%yt_out_file%[m1].mp4"    %yturladd%   
  set m3_url=%m3_cmd%     %comments%      %yturl%  
  
  rem srt only for multilang
  set m4_cmd=yt-dlp                      -f  "bv*[height<=%resolution%]+ba"  --no-mtime     %-o% "%yt_out_file%[m1].mp4"        %yturladd%  
  set m4_url=%m4_cmd%     %comments%     %yturl%
  rem srt only for just en subs
  set m5_cmd=yt-dlp   %sublang%   --write-subs       -f  "bv*[height<=%resolution%]+ba"  --no-mtime --skip-download      %-o% "%yt_out_file%[m1].mp4"        %yturladd%       
  set m5_url=%m5_cmd%    %comments%      %yturl%
 
 
  rem in m2 , yturl might be  a yt playlist url , 
 

 
 
 
 
 

 
  call :manglename %%yturl%%
 
 
 
  set z_3rdsite5=3rdsite5
  set z_3rdsite6=3rdsite6
  set z_3rdsite7=3rdsite7
 
 

  rem set "yt_out_file67=%targettempdir%\%yttsprefix%%%(uploader).%yt_uploader_len%%%(uploader_id)s ---[%%(upload_date)s][ %%(id)s ][%resolution%]--- %%(title).%yt_titlelength% %postfix_ad%%yt_zz_suffix%%yttspostfix%"
  

  set "yt_3rd_out_file=[%%(original_url).50s]__%%(uploader).%yt_uploader_len%%%(uploader_id)s --- [%%(upload_date)s][%resolution%]%%(title).75s__%yttspostfix%"
 
 
  set m6_url=yt-dlp    -f "[height<=%resolution%]"  -o  "%targettempdir%\%yttsprefix%%z_3rdsite6%---%yt_3rd_out_file%[m6].mp4"  --no-mtime   %yturladd%  %yturl%

  set m7_url=yt-dlp   -f 1   -o "%targettempdir%\%yttsprefix%%z_3rdsite7%---%yt_3rd_out_file%[m7].mp4"  --no-mtime   %yturladd%   %yturl%
  set m7a_url=yt-dlp   -f 2   -o "%targettempdir%\%yttsprefix%%z_3rdsite7%---%yt_3rd_out_file%[m7].mp4"  --no-mtime   %yturladd%   %yturl%

  rem m8 for audioonly:audio and more lang vtt
  set m8_cmd=yt-dlp    -f " ba"  --no-mtime -N 4   -k  %-o% "%yt_out_file%[m8].mp4"      %yturladd%    
  set m8_url=%m8_cmd%       %yturl%    
 
 
  rem m9 for jpgonly:webp thumbnails only , 
 
  set m9_cmd=yt-dlp  --skip-download     --no-mtime -N 4   -k  %-o% "%yt_out_file%[m9].mp4"  --write-thumbnail    --no-write-subs    %yturladd%   
  set m9_url=%m9_cmd%   %yturl%    
 
 
  REM put m6 and more at last, because yturladd is being updated FOR THESE ONLY
 
  rem if  defined yt_from_resume set yturladd=%yturladd%   -f "[height<=%resolution%]"
  rem if not defined yt_from_resume set yturladd= %yturladd% 
  
  
  
  
 
  
  
  

  rem for %%a in ( yturl  yaddr    resolution  targettempdir) do call :if  "%%%%a%%" equ "$%%a$" &&(echo set %%a back to default val&set %%a=)





  goto :eof

  rem if defined url_original if /i "%url_original%"  neq "%url_original:force =%"  set forcedownload=1&set forcedownload%colorcmd2%
:url_original 
  rem echo   in :url_original %*|colorit yellow
  set url_original=%*
  rem echo :2
  if not defined url_original call heredoc %~dpnx0& echo        %~sdpn0_history_log2.txt&goto :eof



  set "url_original=%url_original:"=%"
  set "url_original=%url_original:/?=//%"
  rem echo :3
  if not defined url_original call heredoc %~dpnx0& goto :eof
  rem echo :4
  rem set url_original
  for %%a in ("%url_original: =" "%") do if /i "%%~a"=="yturl"    for /f "delims=" %%d in ("%yturl%") do   call   set "url_original=%%url_original:%%~a=%%d%%"

  goto :eof













































:markthis
:mark
  echo in :mark%*|colorit lightblue
  echo:%date% %time% %*  >>%~sdpn0_history_log2.txt&echo tail -n 1     %~sdpn0_history_log2.txt    &tail -n 1     %~sdpn0_history_log2.txt      
  goto :eof











:DO
  rem cls
 
  rem call :m1m7 >nul
  %echo% in :DO 
 
  rem set "rawcommandline=%*"
  echo:  %date%  %time%  %*>>%~sdp0\youtube_justinput.txt

  if not defined lang ( 
    set lang=en,en-zh-cn,en-zh-Hans,en-zh-Hant,zh-cn,zh-hans,zh-hant,zh-hans-en,zh-hant-en,zh,zh-hk,zh-tw,zh,cn,zn,chs,cht,eng,zh-Hans-en-US,zh-Hant-en-US,en-US
    set lang=en,ru-orig,zh,zh-cn,zh-hans,zh-hant,
    rem set lang=en 
    rem zh-hans
    rem set lang=en,zh-cn,zh 
    rem set lang=en,
  )

  if 1==0 we can add another yt-dlp command line in :m1
  if 1==0 if not exist "%targettempdir%\*zh-han*.vtt"  if not exist "%targettempdir%\*en.vtt" (
    set lang=zh-cn,zh-tw,zh
    set m1_url=
    call :m1m7
    %m1_url%


  )





  for %%a in (yt_mtitle myresult_srt myresult_mp4) do if defined %%a echo in :DO  %%a is defined,       |colorit green
  set temp_youtube=__my_dlp
 
 
  set  yt_cfail=



  set cdtemp=%cd%
  set cdtmep=%cd%
  set cachedir=.\__my_dlp
  set yt_mark=
  set yt_mark_done=
  set movelabel=movelabel
  rem set movelabel=move
  if not defined yt_dm1_called set yt_dm1_called=1000
  if not defined yt_dm1_message_idx set yt_dm1_message_idx=1000
  rem  call setclear yt_dm1_message

  rem if not defined mycondaprepare call mycondaprepare.cmd >nul&set mycondaprepare=on
 
  REM this can be viewed as a mini youtube.cmd:
  
 
 
  if /i "%~1"=="r" if  "%~2"=="" (
    for %%b in ( mp4 srt desc )  do  set %%b=
    for %%a in ( "%~3" "%~5" "%~4" )  do   for %%b in ( mp4 srt desc )  do if "%%~a"  equ "%%~b" set %%b=1
    if not defined mp4 if not defined desc if not defined srt if not defined comments set mp4=1&set desc=1&set srt=1
 
 
    rem no need to test 'forcedownload' here.  but mark the flag also. 
    set forcedownload=1
    echo                         YTR:   yturl=%yturl% >>%~sdp0\youtube_justinput.txt
    set temp_youtube=__my_dlp
       
    set echo=echo
    set "colorcmd=|colorit"
    set "colorcmd3=|colorit"
    rem colorcmd2   for :do_move_1 and end :   yturl  , yt_cfail
    
    
    
    set "colorcmd2=|colorit"
       
       
    rem if not defined url_original echo not defined url_original , it is needed by :prework_init
    rem if defined url_original call :yturl
       
       
       
    rem in the normal routine , you are first going in :main_1 which will cd into .\youtubetemp\ 
    rem and then call :DO2 __my_dlp      for  calling   :yt_detect_resume   in , .\youtubetemp\ for finding  targettempdir
    rem  so , :yt_detect_resume is called  .\youtubetemp\.   :cd_anchor is helping you cd.\youtubetemp\
    rem    by  ensure only one substring of 'youtubetemp' is in your %cd%
    if defined yturl (
      set url_nocall_nofirst=%yturl%
      set url_nocall=%yturl%
      set url_original=%yturl%
      rem in deed , we are supposed to already have yturl without the 'force' 'srt' prefix , but we need the srt / nosubs other flag ,
      rem  if   set yturl=xxxx&"youtube r" is the 1st command in cmd.exe
      call :yturl
      call :cd_anchor %yt_download_dir%  
       
       
       
       
       
      rem log the raddr.txt in targettempdir , for 2nd use ,
      rem  2>&1 set targettempdir%colorcmd2%
      
      rem if not exist youtubetemp md youtubetemp  --- cd_anchor already do this
      rem  cd youtubetemp--- cd_anchor already do this
      if defined targettempdir call dir ".\%%targettempdir%%" ||(
        call echo   1-- if defined targettempdir if not exist targettempdir ".\%%targettempdir%%"  call :yt_detect_resume
        call :yt_detect_resume
      )
          
      if defined targettempdir >nul call dir ".\%%targettempdir%%" && call echo   dir test  exist targettempdir ".\%%targettempdir%%" 
          
      if not defined targettempdir (
        call echo 2-- if not defined targettempdir  %%targettempdir%% call :yt_detect_resume 
        call :yt_detect_resume
      )

     
      call echo r2 , cd is %%cd%%
      if not defined url_original set url_original=%yturl%
      set yt_from_resume=1
      call :prework_init %%url_original%%
      call echo r3 :do3 , cd is %%cd%%
      
      rem if not defined targettempdir set  targettempdir=$targettempdir$backfire
              
              
      if defined targettempdir >nul call dir ".\%%targettempdir%%" || (
        set targettempdir
        call echo r3.5 cd is  %%cd%%
        call md "%%targettempdir%%"&& (call echo md targettempdir "%%targettempdir%%" SUC)||(call echo md targettempdir "%%targettempdir%%" FAIL|colorit)
             
             
             
      )
      call :raddr.txt
      call echo r4 cd is  %%cd%%
      rem if defined targettempdir  echo %yturl%>"%targettempdir%\raddr.txt"
      echo call dir "%%targettempdir%%\raddr.txt"
      echo rem call type "%%targettempdir%%\raddr.txt"
      rem :BBBBBBB in :work , will log suc/fail into youtube*log2.txt and __ayt_fails,  resp .
      for /l %%a in (1 1 9) do set m%%a_url=
      call echo in "r" before :alreadydown cd is %%cd%%
      if not defined yttsprefix call :alreadydown
     
      call echo  in "r"  after :alreadydown cd is %%cd%%
      set yt_from_resume=1 from r
      call :work "%%url_original%%"
      set yt_from_resume=
      call :raddr-playlist.txt
      call :disp
      call :randdir_delete_rule ".\\%%targettempdir%%"
    ) else echo NOT DEFINED YTurl  , SO NO CALL :work
       
 
    call :cdtt %cdtemp%
    rem if defined myresult_mp4 exit
    if not defined myresult_mp4 2>&1 set myresult_mp4|colorit
    echo you are using "r", SO MAYBE NO EXIT|colorit yellow
 
    goto :eof1
  )
  rem end of if "r"
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
 
  if not defined resolution set  resolution=360
    
    
  rem echo percentstar is %*|colorit yellow
  call :url_original %%*

  rem echo :5


 
  set url_nocall=%*
 
  rem if defined url_nocall set "url_nocall=%url_nocall:"=%"
  if defined url_nocall set url_nocall=%url_nocall:*call=%
 
  if defined url_nocall set url_nocall=%url_nocall:(=lbrace%
 
  if defined url_nocall set url_nocall=%url_nocall:)=rbrace%
  if defined url_nocall set url_nocall=%url_nocall:/?=//%
  rem echo set url_nocall
  rem since %url_nocall% is going to be called , so it needs a further processing: 
  rem       or   , eat the leading spaces , and subst the first spacechar into  spacechar" , and add a " as suffix , 
  rem      this logic is need as same as dovbs.vbs !!
  rem if defined url_nocall set "url_nocall=%url_nocall:&= AND %"
  if defined url_nocall set "url_nocall=%url_nocall:"=_dq_%"
  if defined url_nocall for /f "tokens=* delims= " %%a in ("%url_nocall%") do set "url_nocall=%%a"
  if defined url_nocall set url_nocall=%url_nocall:_dq_="%
  if defined url_nocall set url_nocall_nofirst=%url_nocall:* =%
  rem echo set url_nocall
  rem set url_nocall

 


  if /i "%~1"=="goto" (
    echo goto :%~2%colorcmd2%
    set srt_setlocal=1
    set myresult_mp4=GOTO MY RESULT MP4 TEST
    goto :%~2

  )

  set ps=%*
  for %%a in (usecookie cookie cookies usecookies ) do if /i "%~1"=="%%a"  (
    if not exist C:\Users\%win_username%\ytdlp md C:\Users\%win_username%\ytdlp
    call tasklist /fi "imagename eq chrom*"|findstr /c:chrom >nul&&(
      echo      Chrome is running , ' yt-dlp --cookies-from-browser will fail
      echo      please exit Chrome and call youtube newcookie again. 
      goto :eof1
    )
    call del /q C:\Users\%win_username%\ytdlp\cookies.txt
    rem  yt-dlp --cookies-from-browser chrome --cookies C:\Users\%win_username%\ytdlp\cookies.txt
    rem  dir C:\Users\%win_username%\ytdlp\cookies.txt
  
    call set yturl=%%ps:%%~a =%%
 
    call echo call yt-dlp --cookies-from-browser chrome        -f "bv*[height<=%resolution%]+ba"  --no-mtime     %%yturl%%|colorit lightblue
    call yt-dlp --cookies-from-browser chrome        -f "bv*[height<=%resolution%]+ba"  --no-mtime     %%yturl%%
    rem %~dpn0_history_log2.txt

    goto :eof1
  )

  rem echo :6
 
  if /i "%~1"=="call"  (
    set mancall=1
    echo call :%url_nocall%%colorcmd2%
    call :%%url_nocall%%   &&set ret=1||set ret=0
    echo CALL END%colorcmd2% green
    goto :eof1
  ) else set mancall=
  rem echo :7



  rem i put these below the if /i "%~1"=="call"  ,in case that the 
  rem  if "%yturl%"=="$yturl$" set yturl=
  rem if "%targettempdir%"=="$targettempdir$" set targettempdir=


  if /i "%~1"=="mark"   call :markthis %*&goto :eof1
  if /i "%~1"=="markthis"   call :markthis %*&goto :eof1
   
 

   
  if /i "%~1"=="find"  call :find %2 %3 %4 %5 %6 %7 %8 %9&call :cdtt %cdtemp%&goto :eof1
 
 
 
  if /i "%~1"=="r"  call :resume %2 %3 %4 %5 %6 %7 %8 %9&call :cdtt %cdtemp%&goto :eof1
  if /i "%~1"=="c"  call :chrome %*&call :cdtt %cdtemp%&goto :eof1
 
  if /i "%~1"=="help"  ( call heredoc %~dpnx0&call :cdtt %cdtemp%&goto :eof1)
 
 
  call :iniparams %%*  ||(echo:IF YOUR URL CONTAINS  "\?" "/?" JUST USE YT-DLP DOWNLOAD IT MANUALLY  - 'set m' for the command line for ytdlp&call :m1m7&GOTO :EOF1)
  set cdtemp=%cd%
  rem echo after call :iniparams ,  cdtemp is %cdtemp%
 
 
  if not defined yturl echo NOT DEFINED YTurl  , SO NO CALL :work&call :m1m7&goto :eof1
 
  if not exist .\youtubetemp md .\youtubetemp
  if not exist ".\youtubetemp" (echo .\youtubetemp does not exist/be created&goto :eof)


 

  call :prework_init %%url_original%%



  set "yt_tempfilevar=%url_original:&=%"
  call :findstr yt_tempfilevar   @ channel playlist&&call :findstr yt_tempfilevar youtu&&call set yt_playlist=%%yt_playlist%%  youtube.cmd
  if "%yturl:~0,2%" equ "PL" set yt_playlist=  -PL-  youtube.cmd
  rem THIS MAY CAUSE DOUBLEQUOTE PROBLEM if "%yaddr_detect_tok:~0,2%" equ "PL" set yt_playlist=  -PL-  youtube.cmd
 


  rem 'call :alreadydown ' should be simplified into :   ' find "%yaddr_detect_tok%"   %~sdpn0_history_log2.txt   &&'
  if /i not "%~1"=="forcem2" if not defined no_alreadydown_check call :alreadydown&& if not defined forcedownload echo not defined forcedownload&goto :eof1
 

 
 
  if not defined yt_mark  if not defined forcedownload call :yaddr_detect_already_running "%%yturl%%"&&(
    call :cdtt %cdtemp%

    rem  here use goto :eof , to keep the title given by  yaddr_detect_already_running 
    if not defined forcedownload  set ret=0&goto :eof
    set dummy=
  )||(
    set dummy=
 
  )
 
  rem echo call :prework_init 's original position




  rem if defined ytthis2 set targettempdir=.\
  rem       if defined ytthis2 if defined yt_fstr_start if defined yt_fstr_last[%yt_fstr_start%] set yt_fstr_last>> %~sdpn0_ytthis2_alreadyd.log4.txt
  rem if defined ytthis2 goto :main_4
 
  rem echo no set targettempdir=


:main_1
  if not exist .\youtubetemp md .\youtubetemp
  cd .\youtubetemp


  for %%a in  ("%cd%.") do if /i not "%%~nxa"=="youtubetemp" (

    echo  We should in a youtubetemp dir ,goto :eof%colorcmd%
    goto :eof
  )
 
  rem do2 aka yt_Detect_resume_unfinished , mainly for targettempdir
  rem assert currentdir is  something\youtubetemp\
 
  rem  >nul call :DO2 __my_dlp
  rem call :prework_init %%url_original%%
  
  
 
   
:main_2
  echo;
  echo;
  set temp_youtube=.\__my_dlp
  rem call :yt_detect_resume to find targettempdir
  if not defined targettempdir echo no TARGETTEMPDIR -  WILL call :yt_detect_resume >%mycongrp1%
  if not defined targettempdir call :yt_detect_resume
  echo: TTD:  %targettempdir%|findstr /i /l /c:targettempdir&& call :yt_detect_resume
  %echo% in :main_2 , targettempdir=%targettempdir%
  
  rem :yt_detect_resume should stick to do3 's md %targettempdir%  , to simulate it is  a 'critical section ' logic, 
  
  if  defined noplayliststart goto :main_3
  if  defined noplaylistcount goto :main_3
   


:main_3
  rem do3 mainly for create targettempdir and writing raddr.txt


  rem we can use this trick to enforce  targettempdir is not created :   for /l %%a in (2 1 50 ) do if not exist "%targettempdir%_%%a" set targettempdir=%targettempdir%_%%a& goto :endthisfor  

  call :DO3 
  rem colorit
 
  
  >nul call :cd
 
  if /i "%~1"=="phony"  del /q %targettempdir%\*.mp4*&del /q %targettempdir%\*.vtt& for /l %%a in  (1 1 1) do (
    echo: this is my mp4>>"%targettempdir%\phony test_%%a have a 中文字 %% in it.mp4.webm"
    rem echo: this is my mp4>>"%targettempdir%\phony test_%%a have a 妈妈 %% in it.mp4.webm.vtt"
 
 
  )
  if /i "%~1"=="force srt phony" del /q %targettempdir%\*.mp4*&del /q %targettempdir%\*.vtt&  for /l %%a in  (1 1 5) do   for /l %%b in  (1 1 %%a) do  (
  
    echo: %%bSIZE >>"%targettempdir%\force srt phony test_%%a have a 中文字  in it.mp4.en.vtt"

  )
  rem if /i "%~1"=="phony" for /l %%a in  (1 1 10) do    dir /b  "%targettempdir%\this is a phany   for test_%%a.mp4.webm"
  rem ytdlp_print mainly for writing raddr.title.txt




:main_4
  rem colorit
  %echo% in :main_4 cd=%cd%
 
 
 
  rem invoking m1--m6 do the real download  , 
  rem invoking do_move_1 to move the finished download
  rem invoking randdir_delete_rule to move the finished download log 
  rem invoking cdtt cdtemp to go back to init dir
  rem colorit 
  rem call echo call :work  "%%url_original%%"%colorcmd2%
 
  call :work "%%url_original%%"
  %echo%   call :work is called ,cd=%cd%
 
  call :disp
  %echo%   call :disp is called,  cd=%cd%
 
  rem cd should be like:  v:\udc6.4x\y.o.utubetemp
  rem cdtemp should be like:  v:\udc6.4x
  call :cdtt %cdtemp%
 
  rem   if not defined yt_mark_done if not defined yt_mark if defined 3rdsite call %~n0 mark    -  this will cause a dead lock
  if 1==0 if not defined yt_mark_done if defined 3rdsite cd .\youtubetemp&set targettempdir=& call :do2  __yt_markdir&   call  :mark & cd..&set  yt_mark_done=1
:main_5
  %echo% in :MAIN_5  cd=%cd%
  goto  :checkmark
 
:checkmark
  %echo% in :CHECKMARK  cd=%cd%
 
  goto :checkmark_end
 
:checkmark_end
  rem echo in :checkmark_end %* cd=%cd% |colorit yellow
  if   defined srt_setlocal goto  :checkmark_end2
  if   defined yt_playlist goto  :checkmark_end2
 
  rem ASSERT: the downloaded file is already moved
 
  if 1==0   dir ".\youtubetemp\%targettempdir%\*.webm"  ".\youtubetemp\%targettempdir%\*.mkv"  ".\youtubetemp\%targettempdir%\*.mp4"   |2>nul  findstr  /i /r /v  /c:"\.f[0-9][0-9][0-9]\." /c:"\.temp\."  &&       (
    2>nul  del ".\youtubetemp\%targettempdir%\*.part"&for %%a in (webm mp4 mkv)  do 2>nul del ".\youtubetemp\%targettempdir%\*.f???.%%a"
  )
        
        
        
  if 1==1   if defined myresult_mp4 (
           
    for %%a in (".\youtubetemp\%targettempdir%\*.part" ".\youtubetemp\%targettempdir%\*.f???.*webm" .\youtubetemp\%targettempdir%\*.f???.*mp4 .\youtubetemp\%targettempdir%\*.f???.*mkv) do echo del "%%a"|colorit yellow
    for %%a in (".\youtubetemp\%targettempdir%\*.part" ".\youtubetemp\%targettempdir%\*.f???.*webm" .\youtubetemp\%targettempdir%\*.f???.*mp4 .\youtubetemp\%targettempdir%\*.f???.*mkv) do   del "%%a" &&echo del ...OK !
  ) else     echo not defined myresult_mp4!!|colorit  
        
  
  )
  call :randdir_delete_rule ".\youtubetemp\%targettempdir%"
 
  set 3RDSITE=
  %echo% KKK
  rem call :YT_title

:checkmark_end2
:for_srt_setlocal
  if defined srt_setlocal goto :eof1



 
  echo: 2>%~sdpn0_testconditions.txt
 



  >nul  call :record_for_downsuc_sites 
  echo finish call :record_for_downsuc_sites 

  dir /b %~sdp0\kill*       >%~sdpn0_testconditions.txt
  if exist %yt_download_dir%\noyt set yt=
  >nul 2>nul set/a 3/yt_finish&& (
    %echo% LLL:exit
    >nul 2>nul  findstr /i /r /c:"^kill  *yt_finish"  %~sdpn0_testconditions.txt  && (
      %echo% LLL-FINDSTR:exit

      >nul 2>nul set/a 3/yt_finish
      if defined yt if not defined yttplaylist if not defined yttplaylist.cmd if not defined yt_doreal if not defined yt_playlist if not defined testremain exit
 
      if not defined yt echo NOT DEFINED YT , SO NO EXIT|colorit grey
 
 
      if   defined yttplaylist echo  DEFINED yttplaylist , SO NO EXIT%colorcmd2% lightblue
      if   defined yt_playlist echo  DEFINED yt_playlist , SO NO EXIT%colorcmd2% lightblue
      
      if defined testremain set testremain
      rem call :ytblah
      %echo% 'youtube.cmd help' - check help for more, 
      set dummy=
    )||echo FAILS:findstr /i /r /c:"^kill  *yt_finish"  %~sdpn0_testconditions.txt , SO NO EXIT%colorcmd% yellow
  )


:workbasic3
  if not defined sim2 call :doend
    
    
  if defined sim2 echo: 2>%~sdpn0_new.txt
  if defined sim2 for /f "tokens=1* delims==" %%a in ( 'set^|findstr /l /v /c:Path' ) do echo:[%%a=%%b]>>%~sdpn0_new.txt
  if defined sim2 echo FINDSTR result%colorcmd2%
  if defined sim2 echo:&echo:&call findstr /v  /l /x /g:%~sdpn0_old.txt %~sdpn0_new.txt&echo:&echo:
  if defined sim2 echo call findstr /v  /l /x /g:%~sdpn0_old.txt %~sdpn0_new.txt
  if defined sim2 echo FINDSTR result   END%colorcmd2%
  rem if not defined myresult_mp4 echo 'youtube r ' or 'yt   r ' to retry download
  echo:
  1>&2 echo:
  rem set yt_cfail
  rem set yturl
  >nul 2>nul set /a 3/yt_finish
  rem real end of youtube.cmd so goto :eof1
  REM REAL END OF YOUTUBE.CMD SO GOTO :EOF1
  goto :eof1
:enddo














:alreadydown
 
  set ret=0
    
  call :yaddr_detect_alreadydown "%%url_original%%"&&(
    set ret=1
    if not defined yt_playlist (call set yttsprefix=__alreadydown--%%yt_find2_hit%%--) else set yttsprefix=%yttsprefix%
    if defined nohead set yttsprefix=
    call set cdtemp2=%%cd%%
 

    rem if defined forcedownload <nul set/p=attempt to download again at:%date% %time% >>.\youtubetemp\__alreadydownload_.txt
    rem <nul set/p=%date% %time% >>.\youtubetemp\__alreadydownload_.txt
    <nul set/p=%date% %time% >>"%~dpn0_history_log3.txt"
    rem set yt_fstr_local >>.\youtubetemp\__alreadydownload_.txt
    set yt_fstr_local >>"%~dpn0_history_log3.txt"



 
    call :cdtt %%cdtemp2%%
 
    if not defined forcedownload set ret=0&goto :eof
    set dummy=
  )||(
    set dummy=
    set yttsprefix=
  )
  if   defined forcealready if not defined yttsprefix call set yttsprefix=__alreadydown--1--
  >nul 2>nul set /a 3/ret
  goto :eof













:cd_anchor
  
  
  
 
  %echo% in :cd_anchor %*
  set anchordir=%cd%
  if not "%~1"==""   set anchordir=%~1& md "%~1"
  set anchordir
  if not "%~1"=="" if not exist "%~1" echo "%~1" is not exist &goto :eof
  if not "%~1"=="" call cdtt "%~1"||(echo "%~1" is not a dir &goto :eof)
  echo cd is %cd%
:cd_anchor1
  %echo% in :cd_anchor1 %*
  for %%a in ("%anchordir%.") do if /i "%%~nxa"=="youtubetemp" cd..&goto   :cd_anchor1
  if not exist .\youtubetemp md .\youtubetemp
  cd .\youtubetemp
  
  goto :eof











:DOend



  if not defined srt_setlocal (
    echo Start at %yt_starttime%
    1>&2 echo Start at %yt_starttime%

    echo Finish/Err at %yt_finishtime%
    1>&2 echo Finish/Err at %yt_finishtime%
    rem echo  YT_FINISH=%yt_finish% %colorcmd%
    rem 1>&2  set yt_finish%colorcmd%

 
  )
  echo:
  echo:
 
  echo:
  echo:


:DOend1
  %echo% in :DOend1  
 
  >nul 2>nul set/a 3/(yt_finish)|| if not defined myresult_mp4 (
    if not defined myresult_Srt (
      call echo:%date%,%time%; NO SRT ;%%yturl%%      ;>>%~dpn0_history_log2_err.txt
    ) else (

      call echo:%date%,%time%; HAS SRT ;%%yturl%% ;%%myresult_srt%%      ;>>%~dpn0_history_log2_err.txt
    )

  ) 

  >nul 2>nul set/a 3/(yt_finish)&& goto :doend_2




  if not defined  yt_cfail call :yt_title_cfail


:DOend1b
  %echo% in :DOend1b  
 



  if not exist .\youtubetemp\__my_dlp md  .\youtubetemp\__my_dlp
  <nul call set/p=%date% %time%;%yturl%;%targettempdir%;  >>.\youtubetemp\__my_dlp\__ayt_fails.txt
  1>>.\youtubetemp\__my_dlp\__ayt_fails.txt set  yt_cfail
  rem   2>>.\youtubetemp\__my_dlp\__ayt_fails.txt set  yt_cfail
  echo:  >>.\youtubetemp\__my_dlp\__ayt_fails.txt




:DOend2
:DOend_2
  %echo% in :DOend_2  
  rem   cmd soft issue : I cannot use if -clause in  '()%colorcmd2% yellow'   ,such as (if defined yt_cfail  set yt_cfail) %colorcmd2% yellow
  rem   cmd soft issue 2 : I cannot use if -clause in  '()%colorcmd2% yellow'    does not support redir from stderr to stdout , such as  set yt_cfail 2>&1
  >nul 2>nul set /a 3/yt_finish||(
    set dummy=
    rem you cannot use REM in the code blocks that is going to be piped to outer command !
 
    rem      echo yturl=%yturl%%colorcmd2% yellow
            
    rem set myresult_srt
    rem set myresult_mp4
    rem set myresult_maybe_part
 
  )
  echo in :DOend_2 's end 


:DOend3
  echo in :DOend3  

  rem echo ;     'set yt_from_resume=1', and 
  rem echo ;      'yt/ytt/yttt/youtube   force    YTURL ' to force download from this url by resolution: 360/720/1080, resp.
  rem echo 'ytuu' and   'ytuu "" playlist '  to list the unfinished / failed downloads  
 
 
  rem >nul 2>nul set /a 3/yt_finish||set yt_finish 2>&1%colorcmd% yellow
  >nul 2>nul set /a 3/yt_finish||echo "yt_finish=%yt_finish%, fail=%fail%, yt_cfail=%yt_cfail%"|colorit yellow
  >nul 2>nul set /a 3/yt_finish||echo "%yturl%"|colorit green
 





  set yt_printtitle=
 
  rem if not defined myresult_maybe_part if not defined myresult_srt if not defined myresult_mp4 echo not defined MYRESULT_MAYBE_PART not defined MYRESULT_SRT not defined MYRESULT_MP4 |colorit 
  rem set yt_printtitle|colorit green

  rem keep in mind , this is not the real end of youtube.cmd
  goto :eof


















:YT_title
  call :yt_title_cfail&goto :eof
 
 
  goto :eof

  myresult_maybe_part




:m1m7_aux

  To invoke m1_url with not losing the tilde/s ,  should do the below :
  since normal http 

  v:\your_desktop_dir\youtubetemp>for %a in ("%yturl%") do set cmd=calc %~a

  v:\your_desktop_dir\youtubetemp>set cmd=calc ccccc^^^^^^fffffff

  v:\your_desktop_dir\youtubetemp>set cmd
  cmd=calc ccccc^^^^^^fffffff
  url_nocall=force ccccc^^^^^^fffffff
  url_original=force ccccc^^^^^^fffffff

  v:\your_desktop_dir\youtubetemp>for /f  "delims="  %a in    ("%cmd%") do %a

  v:\your_desktop_dir\youtubetemp>calc ccccc^^^^^^fffffff


  goto :eof

 



 
 























 

:record_for_downsuc_sites
  %echo% in :record_for_downsuc_sites 
 
  set yt_downsuc_sites=
  2>nul >nul set myresult_mp4&& set yt_downsuc_sites=yt_downsuc_sites
  2>nul >nul set myresult_mp4|| set yt_downsuc_sites=yt_downfail_sites
 
  set currsucsite=
  for     /f   "tokens=1,2 delims=:\/"   %%a in ("%yturl%") do (
    set "currsucsite=%%b"
    rem  set "currsucsite=%%b"

  )
 

  rem set currsucsite

  if not defined currsucsite set currsucsite=__currsucsite_empty
  set currsucsite%colorcmd% green
  rem call findstr   /l /i /c:"%currsucsite%"     %~sdp0\yt_downsuc_sites\*.txt||
  call :manglename "%currsucsite%"
  if not exist "%~sdp0\%yt_downsuc_sites%" md %~sdp0\%yt_downsuc_sites%
  <nul set/p as=%date%,%time%,%yturl%;>>%~sdp0\%yt_downsuc_sites%\%manglename%.txt

 
  2>nul >nul set myresult_mp4&&set myresult_mp4>>%~sdp0\%yt_downsuc_sites%\%manglename%.txt
  echo:>>%~sdp0\%yt_downsuc_sites%\%manglename%.txt



  goto :eof


  rem goto :record_for_downsuc_end
 
:record_for_downsuc_fail
  %echo% in :record_for_downsuc_fail  
  call :manglename "%yturl%"
  if not exist "%~sdp0\yt_downfail_sites" md %~sdp0\yt_downfail_sites
  rem <nul set/p=%date%,%time%,%*;>>%~sdp0\yt_downfail_sites\%manglename%.txt

  %echo% GGGGGGGGGGGGGGGGGG
 
  rem cmd soft issue here : 
  rem set ggg>>1.txt=SL9WIPSd10M   ---- this will cause ggg=SL9WIPSd10M
  rem set ggg >>1.txt=SL9WIPSd10M   ---- this will cause ggg =SL9WIPSd10M
 
  rem set myresult_mp4=
  rem if not defined   myresult_mp4 set myresult_mp4=TEST DATA FOR MYRESULT MP4
  rem set myresult_mp4
  %echo% set myresult_mp4 append into %~sdp0\yt_downfail_sites\%manglename%.txt
  rem set myresult_mp4>>%~sdp0\yt_downfail_sites\%manglename%.txt
  rem set myresult_mp4
  rem set myresult_mp4 2>>%~sdp0\yt_downfail_sites\%manglename%.txt
  rem set myresult_mp4
 
:record_for_downsuc_end
 
  goto :eof








  REM Todo  :not to do anything . because some actions you think is needed on this , is just the wrong move of your mind  ! think about it  !

 
 

  --sub-lang en%morelang%  --write-thumbnail 
  --write-subs --write-auto-subs



:m_common
  echo in :m_common %*       cd=%cd%,  m_used=%m_used%,  res=%resolution%,  yturl=%yturl% 
  if defined %1_url (1>&2 set %1_url&set %1_url) else 1>&2    set %1&set %1
  
   
  call set url_lastused=%%%1_url%%
 
  rem set %1_url 1>&2
  echo;
 


  set /a m_used[%1]+=1
  set m_used=
  for /l %%a in (1 1 9 )   do if defined m_used[m%%a] call set m_used=%%m_used%% m%%a:%%m_used[m%%a]%%,
  set m_used=%1, %m_used%   
  set m_used_collect=%1 %m_used_collect%
  call :yt_cprefix >nul

  set targetno=%targettempdir:*rand=%
  call :m_title
  rem  for /l %%a in (1 1 7) do if not defined m%%a_url call :m1m7
 
  REM  ONLY DO THIS FOR M1 M2 M3 M4 M5 
 
  echo;






 
  goto :eof
:m_title

  set myresult_be=
 
  if defined myresult_jpg set "myresult_be=%myresult_jpg%"
 
  if defined myresult_srt set "myresult_be=%myresult_srt%"
 
  if defined myresult_maybe_desc set "myresult_be=%myresult_maybe_desc%"
 
  if defined myresult_maybe_part set "myresult_be=%myresult_maybe_part%"
  if defined myresult_mp4 set "myresult_be=%myresult_mp4%"


  rem in this order , no need to use things like title ...... &&(goto :eof)

  title yt_downloading: :%m_used%, res:%resolution%p ,Rand:%targetno%,  ytcl_short_mc:%yturl:~0,20%  ... %yturl:~-20%  notitle  
  title yt_downloading: :%m_used%, res:%resolution%p ,Rand:%targetno%,  ytcl_short_mc:%yturl:~0,20%  ... %yturl:~-20% .."%yt_cfail:~-40,30%" 
  title yt_downloading:%m_used%,%yt_cprefix%,%yttsprefix%,Res:%resolution%p,Rand:%targetno%,yturl:%yturl:~-25%,"%yt_cfail:~0,30%"..."%yt_cfail:~-40,30%" 
  goto :eof
  goto :eof

:echothis 3 blah

  set subarg1=%~1
  if not defined subarg1 goto :eof
  for /l %%a in (1 1 %1) do echo:%2 %3 %4 %5 %6 %7 %8 %9

  goto :eof

 
 
:m6
 
  set ytdlpret=0
 
  (  echo in :M6
  
  set m6_url)| 1>&2  colorit green final
    
 

  1>&2 (%m6_url%%ytdlpcmd_postfix%)&& set ytdlpret=1
 
 
  goto :eof
 
:m7
  set ytdlpret=0
  
 
  (
    echo in :M7
    set m7_url
  )|     1>&2   colorit lightpink
    
 

  1>&2  (%m7_url%%ytdlpcmd_postfix%)&& set ytdlpret=1


 
  goto :eof
 
 
:m8
:m8
  rem for audioonly
  set ytdlpret=0
 
  call :m_common m8 %*
  1>&2 echo in :M8



  (
    echo in :m8 %*
    set m8_url
  ) |  1>&2  colorit purple
    


  (%m8_url%%ytdlpcmd_postfix%)&& set ytdlpret=1
 
  goto :eof
 


:m9
  rem for jpgonly
  set ytdlpret=0
 
  call :m_common m9 %*
  1>&2 echo in :M9
 
   
   
   
  (
    echo in :m9 %*
    set m9_url
  )   |1>&2   colorit purple
    

  (%m9_url%%ytdlpcmd_postfix%)&& set ytdlpret=1
 
  goto :eof
 



:findrandom
:randomfind


  if defined url_original set "url_for_find=%url_original:*call=%"
  if defined url_for_find set "url_for_find=%url_for_find:*findrandom=%"
  if defined url_for_find set "url_for_find=%url_for_find:*randomfind=%"
  if not defined url_for_find set url_for_find&goto :eof
  for /f  "tokens=* delims= "    %%a in  ("%url_for_find%") do  set url_for_find=%%a

  %echo% in :findrandom %url_for_find%












  goto :eof
:find
:search
 
  echo in :find  %*

  if defined url_original set "url_for_find=%url_original:*call=%"
  if defined url_for_find set "url_for_find=%url_for_find:*find=%"
  if not defined url_for_find set url_for_find&goto :eof
  for /f  "tokens=* delims= "    %%a in  ("%url_for_find%") do  set url_for_find=%%a

  echo in :find url_for_find=%url_for_find%|colorit lightpurple




  set shift=0
  if "%~1"==""  echo please specify the keyword to search ,&goto :eof

  rem %~sdpn0_history_log2_ansi.txt  %~sdpn0_history_log2_ansi_to_utf8.txt 
  set findtarget=  %~sdpn0_history_log2_ansi_to_utf8.txt  %~sdpn0_history_log2.txt 
  set nparams=1
  echo call nfile %url_for_find%
  call nfile %%url_for_find%%>nul 2>nul
  set /a nfile=nfile[1]
  set app_cmdline
  if "%nfile%"=="0" (

    set /a nfile=5
    echo nfile is set to default val '5'
    rem echo use '%~n0 find x "your search string" ' to set nfile to  x 
    rem echo 1:     %1
    rem echo 2:     %2
    rem echo *:     %*
    rem echo 4:     %4
    rem echo 5:     %5
  )
  rem set nfile

 
  rem echo in :find1|colorit yellow


  if "%app_cmdline: =%"=="" (

    (echo youtube.cmd:  , in :find 
    set nfile
    echo empty params 
  )%colorcmd% 
  goto :eof
  )


  set disp=
  call :grep_and
  call :findtarget
  goto :eof

:grep_and

  set gc=
  set cc=3
  for %%a in (%app_cmdline%) do (
    set zc=%%~a
    >nul 2>nul set/a 3/cc||call echo keep in mind " :find " only support up to 3 args , "%%~a"  and the following is ignored
    >nul 2>nul set/a 3/cc||goto :grep_and_finish
    if not defined gc set "gc=grep -n -i -e %%~a  %findtarget% "
    if   defined gc call set "gc=  %%gc%%|grep  -i -e %%~a"

    set /a cc-=1

  )
:grep_and_finish
  echo in :grep_and_finish
  set gc
  goto :eof


 
:findtarget
  echo in :findtarget
 
  set findtempfile=%~sdpn0_findtemp1.txt
  echo: 2>%findtempfile% 1>nul
  <nul set/p= "%gc%"
  rem echo: tail -n %nfile%
  %gc%   |tail -n %nfile% >%~sdpn0_findres.txt
  set ncc=0

 
  echo type %~sdpn0_findres.txt
 
  type %~sdpn0_findres.txt|tocolor_find "\([0-9][0-9][0-9][0-9]\/[0-9][0-9]\/[0-9][0-9]\)"
 
 
  set app_cmdbak=%app_url%
  for /f "tokens=1,2,*delims==&" %%a in ("%app_url%") do (

    set testa=%%a
    set testb=%%b
    if defined testb set app_url=%%b
    if not defined testb if defined testa set app_url=%%a


  )
  if "%app_cmdbak%" neq "%app_url%"  echo  youtube find "%app_cmdbak%"
  if "%app_cmdbak%" neq "%app_url%"  echo you might also try: youtube find "%app_url%"
 
  goto :eof




:time
  time /t 

  goto :eof

:empty
  echo;
  echo;Newest downloaded : 
  echo;

  call :latestlog
  echo;
  echo;
  echo;
  echo try  '%~n0 help' for more...

  goto :eof











:chompheadspace

  if "%~1"==""  goto :eof
  if not defined %1 goto :eof

  call set chomphead=%%%1%%
  if not defined chomphead goto :eof
  for /f  "tokens=* delims= "  %%a in ("%chomphead%")  do set "%1=%%a"




  goto :eof


:cd
  set CURRENTDIR[%~1]=%CD%
  set CURRENTDIR[%~1]
  set targettempdir
  goto :eof









         
:prework_init
  rem echo in :prework_init
  rem 1>&2 echo stderr: in :prework_init
 
 
  if not defined resolution set  resolution=360

  set yt_tempfilevar=%*
  if defined yt_tempfilevar set "yt_tempfilevar=%yt_tempfilevar:*srt =%"
  if defined yt_tempfilevar set "yt_tempfilevar=%yt_tempfilevar:*force =%"
  if defined yt_tempfilevar set "yt_tempfilevar=%yt_tempfilevar:*audioonly =%"
  if defined yt_tempfilevar set "yt_tempfilevar=%yt_tempfilevar:*jpgonly =%"
  if defined yt_tempfilevar set "yt_tempfilevar=%yt_tempfilevar:*mark =%"



     
  rem 1>&2 echo in :prework_init2
  rem if not defined sites_1 set sites_1= bang  bilibili hamster flix  upornia eporner
  call :finddelay yt_tempfilevar %sites_1% &&(  
    rem   if not defined yt_from_resume if %resolution% leq 640 set resolution=640
    rem if not defined yt_from_resume set resolution=640
    rem if not defined yt_from_resume  set resolution=360
    rem call set resolution640= %%resolution640%% _set_from_youtube.cmd
    set m5=
               
    set m6=set from youtube.cmd
              
    set dummy=
  )||(
    rem set m5=
    rem set m6=
    set dummy=
  )
              
  rem 1>&2 echo in :prework_init3
  call len len yt_tempfilevar
 

  call :if %%len%% gtr 13&&(call :finddelay yt_tempfilevar http&&( call :finddelay yt_tempfilevar youtube|| (call :finddelay yt_tempfilevar youtu.be||  (
          set m5=
          set m6=1
          set 3rdsite=1
            
        ) 
      )
    )
  )
  rem 1>&2 echo in :prework_init4
  (

    for %%a in (  yt_short                                         ) do set %%a=



               





    call :finddelay yt_tempfilevar shorts /video   &&call set yt_short=%%yt_short%% youtube.cmd
    call :finddelay yt_tempfilevar   @ channel playlist&&call :finddelay yt_tempfilevar youtu&&call set yt_playlist=%%yt_playlist%%  youtube.cmd
    rem          if "%yturl:~0,2%" equ "PL" set yt_playlist=  -PL-  youtube.cmd
    rem   if "%yaddr_detect_tok:~0,2%" equ "PL" set yt_playlist=  -PL-  youtube.cmd
            
            
            
    rem 1>&2      echo in :prework_init5
    rem &call  set resolution720=%%resolution720%% _set_from_youtube.cmd
    call :finddelay yt_tempfilevar shorts   &&(  if %resolution% lss 1500     set /a resolution=1500)
            
    if not defined len call len len yt_tempfilevar
 
            
    rem  here FAIL condition is used!!

            
    1>&2 echo in :prework_init6
    rem  here SUCCESS condition is used!!
    call :if %%len%% gtr 13&&(call :finddelay yt_tempfilevar http&&( call :finddelay yt_tempfilevar spankbang&& (call :finddelay yt_tempfilevar spankbang&&  (
            
            rem set m7=1
            set 3rdsite=1
            echo set 3rdsite=1 in prework_init6|colorit yellow
          ) ||set   3rdsite=
        )||set   3rdsite=
      )||set   3rdsite=
    )||set   3rdsite=
            
            
                   
            
  )
  (
    set m6
    set 3rdsite
    set yt_short
    set yt_playlist
  )|colorit green







  rem  set len& set yt_tempfilevar&set m6&set m7
 



  goto :eof









:worklite
  rem   after  :iniparams      and     :prework_init are called ,    
  rem   TODO   call :yturl can be up to myappurl.cmd
  call :m1m7

 
  (for %%a in (9 8 7 2 )  do if defined m%%a call :work_do_thunk %%a)&goto :worklite_end
  (for %%a in (6 )  do if defined m%%a call :work_do_thunk 6 7)&goto :worklite_end
 
  

  call :work_do_thunk 1 2 5 5 

:worklite_end
 

  goto :eof




:work_do_thunk
  set cdold=%cd%
  for %%y in (%*) do (
    echo we are calling:|colorit lightgreen
    set m%%y_url|colorit lightgreen
    call set c_url=%%m%%y_url%%
    if "%%y" equ "2" cd %targettempdir%
    call %%c_url%%
    if "%%y" equ "2" cd %old%
    call :do_move_1 callwork&&goto :eof


  )
 
  goto :eof






  if defined m2 (
    (echo M2 is def
    echo M2 is def)%colorcmd% 
    cd %targettempdir%
    
    call :m2 %*
    cd  ..\..
    set ret=1
    call  :do_move_1 callwork >nul
    goto :eof

  )

:work
  rem  TODO : to omit all the :mx routines,  use :worklite instead , 

  %echo% in :work
  1>&2 %echo% in :work
  rem colorit %echo% in :work%colorcmd2%


  if defined yt_playlist if not exist "%targettempdir%\raddr-playlist.txt"  copy /y "%targettempdir%\raddr.txt" "%targettempdir%\raddr-playlist.txt" 


  if defined raddr-playlist call :raddr-playlist& goto :eof
  if defined raddr-playlist_only call :raddr-playlist& goto :eof

:before_callingm1m7
  rem if defined yt_playlist call yttplaylist_getinterval2.cmd "%%yturl%%"
  rem if defined yt_playlist set yturl=%item_missing%
  rem if defined yt_playlist echo yt_playlist's yturl is %yturl%|colorit











  set m_used=
  set ytdlpsuc=0
  rem if defined srt call yt-dlp 
  if /i "%~1"=="phony"  (
    set yaddr=phony
    set yaddr 
    set myaddr2=this is a phony for test.ADDRF
    goto :eof
  ) 

  if /i "%~1"=="force srt phony"  (
    set yaddr=force srt phony
    set yaddr 
    set myaddr2=this is a force srt phony for test.ADDRF
    goto :eof
  ) 



  rem DEFINE M1 --- M5 HERE;
  call :m1m7 %*

  if defined sim2 goto :eof
 


  rem it is recommended that :do move 1 is always called WITHIN :work , and AROUND call :mX, in case that do_move_1 only use delta/local logic to determine if download suc/fail. 

  for %%d in (m9 m8  ) do if defined %%d (

    if 1==0 (echo call :%%d %*|colorit blue
    call :%%d %*
  )

  if 1==1 (
    call :m_common %%d
    rem     call :m1m7
    call   %%%%d_url%%&&  set ytdlpret=1
  )

  >nul 2>nul call  :do_move_1 callwork  && (set %%d=&goto :eof)

  )
  for %%d in (m9 m8  ) do if defined %%d goto :eof

:callmx
  echo in  :callmx
 
  rem for test:    https://www.youtube.com/shorts/sbGCSj4mWMg

  set m10_url=yt-dlp -f sb0 --keep-fragments  --no-overwrites -o "%targettempdir%\%manualdate%__%%(uploader).20s%%(uploader_id).20s ---[%%(upload_date)s][ %%(id)s ][360]--- %%(title).52s[m1].mhtml"         -N 1 %yturl%

  rem  set m11_url=
  rem  set m12_url=

  for /l %%d in ( 10 1 20  ) do if defined m%%d (
    call echo call :      m%%d|colorit lightpink
    call echo call :      %%m%%d_url%%|colorit lightpink
    call %%m%%d_url%%

  )

  for /l %%d in ( 10 1 20  ) do if defined m%%d goto :eof              

:callm6
  echo in :callm6
  if defined m6 (
    rem initialize default resolution for m5 m6
    if not defined yt_from_resume set resolution=360
    rem if not defined sites_2 set sites_2=/c:"xvideos.com"
    if not defined yt_from_resume set m6_url|2>nul findstr /l %sites_2%&&(
      set resolution=550
      set m6_url=
      call :m1m7
      set m6_cmd|colorit yellow
                                
    )
    rem    if not defined forcedownload call :yaddr_detect_already_running&&if 1==1 set ret=0&goto :eof
    2>nul >nul  call  :do_move_1 callwork
                         
    rem 
    for %%d in (m7a m7   m6 m6:550 m6 m6:550 m7 m7 m6:550 m6 m6:550 m6 m6:550 m6 m6:550 ) do for /f "tokens=1-2 delims=:" %%e in ("%%~d") do (
      echo m6m6m6m6m6m6m6m6m6m6m6m6m6m6m6m6m6m6
                          
                               
      set test=%%f
      if defined test set resolution=%%f
                               
      rem echo         call :%%e %*|colorit lightpurple
      if 1==0  ( echo         call :%%e %* 
      call :%%e %*
    )
    rem or do the same as m1-m5
    if 1==1 (
      call :m_common %%e
      call :m1m7 >nul
      rem call   %%%%e_cmd%%  --write-description %%yturl%%
      set %%e| tee -a %targettempdir%\log.txt
      call   %%%%e_url%% |tee -a %targettempdir%\log.txt
      rem call   %%%%e_cmd%%  --write-auto-subs etc etc  %%yturl%%
    )
                               
    for %%a in ( %targettempdir%\*.mp4) do if not exist "%%~dpnxa.url.description" set %%e_url>>"%%~dpnxa.url.description"
                               
    2>nul >nul call  :do_move_1 callwork  
    set /a 3/mp4for&& (
      echo in :call m6 call  :do_move_1 callwork   SUC|colorit lightblue
      goto :eof
    )
    timeout /t 5
  )
                         
                       
 
  )     
  for %%d in ( m6  ) do if defined %%d goto :eof              

 
 
 
 







  REM Assert : below will be not reached , 



 

:workbasic
  echo in :workbasic
 
  rem echo on
  if not defined yt_playlist 2>nul >nul call  :do_move_1 callwork 
 
 
 
 
 
 
  set logfile=%~sdpn0_history_log2.txt
  for %%a in (%logfile%) do call tempsize %%~za
       
  echo LOGFILE:  %logfile% , Size: %tempsize% 
  call  :callm1_m3 %n% "%m%"
:Work_end
  goto :eof








:callm1_m3
:download_xxx
  echo in :callm1_m3 %* 
  if not defined yt_playlist 2>nul >nul call  :do_move_1 callwork 
     
     
  rem do real download for others:
  set comments
  set mp4 
  set srt 
  set desc 
  for %%a in (  comments) do if defined %%a (
    set m0_%%a|colorit yellow
    if not defined m0_%%a echo not defined m0_%%a|colorit red
       
    if not defined sim call %%m0_%%a%%
  )
     
  for %%a in (m8) do if defined %%a ( 
    call echo    call %%%%a_url%%|colorit lightpink
    echo   goto :download_xxx_end|colorit lightpink
    if not defined sim call call %%%%a_url%%
    goto :download_xxx_end
  )
     
     
  for %%a in (desc srt jpg comments mp4 ) do if defined %%a ( 
     
    if /i "%%a" equ "desc" echo  call :DOWNLOAD_%%a     %1 %2|colorit purple
    if /i "%%a" equ "desc" set m0_Desc
    if /i "%%a" equ "mp4" echo  call :DOWNLOAD_%%a     %1 %2|colorit green
    if /i "%%a" equ "mp4"  set m1_url
    if /i "%%a" equ "srt" echo  call :DOWNLOAD_%%a     %1 %2|colorit darkblue
    if /i "%%a" equ "srt"  set m0_url
    rem   if /i "%%a" equ "srt"  if defined list call :DOWNLOAD_%%a     %1 %2   ----- this is merged into  call :download_srt  %1 %2
    if /i "%%a" equ "jpg" echo  call :DOWNLOAD_%%a     %1 %2|colorit lightpink
    if /i "%%a" equ "jpg" set m9_url
 
 
 

     
     
     
    rem DO the real download: 
    if not defined sim call :download_%%a     %1 %2
    
     
  )
     
:download_xxx_end
  goto :eof   
     
     
:DOWNLOAD_desc
  echo in :DOWNLOAD_desc
  if "%yturl%" neq "testout"   set m1_url|findstr /l /i /c:write-description   || (
    echo:
    call :m_common m0_desc
 
    if defined yt_playlist call %%m0_desc%%    
    if not defined yt_playlist if not exist "%targettempdir%\*.description" call %%m0_desc%%    
    rem  |sed -ne "/\[info/p"
  )  
  dir /b "%targettempdir%\*.description"|head -n 10
  dir /b "%targettempdir%\*.description"|head -n 10 1>&2
 
 
  if "%yturl%" equ  "testout"  echo testout >"%targettempdir%\test&out.description"

  rem dir "%targettempdir%\testout.description"|colorit blue
  call :domove1 testdesc
  goto :eof   
:DOWNLOAD_mp4
  echo in :DOWNLOAD_mp4
  if   "%yturl%"=="testout"   (
    call :m_common testdesc
   
    echo testout >"%targettempdir%\testout.mp4"&set "myresult_mp4=test&out.mp4"
  )
  if   not "%yturl%"=="testout"  for /L %%x in (1 1 %1  ) do  for %%y in (%~2   ) do (
    if   defined yt_playlist echo PLAYLISTy:%%y,  x:%%x|colorit green
    echo y:%%y,  x:%%x
 
  
    call :callm1_m3_for&&(echo SUC: call :callm1_m3_for on y:%%y,  x:%%x& goto :DOWNLOAD_mp4_endfor1)||(echo FAIL: call :callm1_m3_for on y:%%y,  x:%%x)



    if   defined yt_playlist goto :callm1_m3_endfor1

  )

 
  rem forend1
:DOWNLOAD_mp4_endfor1
  goto :eof   
:DOWNLOAD_srt
  echo in :DOWNLOAD_srt
  echo:
  echo in :callm1_m3_endfor1 %*  
  
  if not "%yturl%"=="testout"   set m1_url|findstr /l /i /c:write-subs  /c:sub-lang || (
    echo:
    call :m_common m0
    set m0_url
  
    call %%m0_url%%  
  )
  if   "%yturl%"=="testout"   (
    call :m_common testsrt
    echo testout >"%targettempdir%\testout.vtt"&set "myresult_srt=test&out.mp4.vtt"
  )
  rem dir  "%targettempdir%\testout.vtt"|colorit yellow
    
  goto :eof   



:download_jpg
  1>&2 echo in :DOWNLOAD_JPG
  echo in :DOWNLOAD_JPG
  if not "%yturl%"=="testout" (
    call :m_common m9
   
    call %%m9_url%%  
 
  ) else (
    call :m_common testJPG
    echo 2:>"%targettempdir%\J-p-g-testout.webp"
  )
  echo in download_jpg call :do_move_1 
  call :do_move_1 testjpg
  rem 
  rem  for grab more subtitles langs , 
  rem  for /L %%a in (1 1 10) do if defined m0_srt%%a call %%m0_srt%%a%%
  goto :eof   
   
:download_others
  1>&2 echo in :  :download_others
  echo in :   :download_others
   
    
   
  goto :eof   
   
   
   
   
   
:callm1_m3_for
  set ret=0
 
  rem if /i "%yturl%"=="Ohk986VcUDU"  goto :callm1_m3_for_ret

 
  for %%A in (1) do  if defined %%y call :if   "%%%%y%%" neq "skip"&& (
 

 
    
    (
      echo: CALL %%y_url
    ) 
     
     
     
    rem if "%%x" neq "2" set nosub=&set %%y_url=&call :m1m7
    rem for %%z in (2) do if "%%x"=="%%z" set nosub=1& set nosub|colorit&set %%y_url=&call :m1m7
      
     
    call :m_common %%y
    echo:
    set %%y_url
    echo:
    
    
    set ytdlpret=0
 
 
    rem call %%%%y_url%%&&  set ytdlpret=1
    2>&1 call %%%%y_url%%|tee -a %targettempdir%\log.txt
    
    rem call :domove1test
    rem echo  call  :do_move_1 callwork |colorit lightblue
     
:callwork1
  call  :do_move_1 callwork  
  rem 
  set /a 3/mp4for&&  ( echo SUC:call  :do_move_1 callwork &set /a ret=1 &goto :callm1_m3_for_ret)|| ( echo FAIL:call  :do_move_1 callwork &set /a ret=0 &goto :callm1_m3_for_ret)
  rem echo  END call  :do_move_1 callwork |colorit lightblue
        
        
        
                
  set dummy=
  )    ||echo %%y 's val is 'skip' |colorit
  rem //endfor
:callm1_m3_for_ret
  rem >nul 2>nul set /a 3/ret ||echo in  :callm1_m3_for_ret , ret=%ret%|colorit 
  rem >nul 2>nul set /a 3/ret &&echo in  :callm1_m3_for_ret , ret=%ret%|colorit green
  >nul 2>nul set /a 3/ret ||       timeout /t 2
        
  >nul 2>nul set /a 3/ret
  goto :eof
   
   
   
   
   
   
   
                
:call_m_general
  rem call setclear callcount
  set cdold=%cd%
  if defined srt set m3=
  for %%y in (m1 m3 m1 m3  m2  m6 m6 m6 m7 m8 m9 ) do if defined %%y call :if   "%%%%y%%" neq "skip" && (
    
    rem set /a callcount[%%y]+=1
    rem tamper with resolution , according to callcount or url
 
    rem callcount , like this :    set /a temptest=callcount[%%y]-1, 3/temptest||
    rem url,  like this :         if not defined yt_from_resume set m6_url|2>nul findstr /l /c:"xvideos.com"&&(          set resolution=550&                      set m6_url=&                      call :m1m7&                      set m6_cmd|colorit yellow              )
    if /i %%y=="m2" cd "%targettempdir%" 
    call :%%y %*  
    rem call :%%y   or call   :%%%%y_url%%
    
    if /i %%y=="m2"  cd %cdold%
    2>nul >nul  call  :do_move_1 callwork  &&  ( goto :eof)
    
    call :if   "%%%%y%%" neq "skip" && timeout /t 5 
    call :if   "%%%%y%%" neq "skip" && timeout /t 5  
                
    set dummy=
  )    ||echo %%y 's val is 'skip' |colorit
 
  goto :eof         
 
 
   
   
             
:pl
:mpl
  rem     set yturl=%* ,  so we can do this : youtube call mpl -I 3:5  c:\users\%username%\23.txt/yturl
  echo in :mpl %*  cd=%cd%    |colorit green
  rem echo on
 

  set yturl=%*
  set ilo=
  set ihi=
  rem for /f  "tokens=1,2  delims=:"  %%u in ('echo:%yturl%^|sed -ne "s/-I  *\([0-9][0-9]*:[0-9][0-9]*\) .*/\1/p           "') do    set ilo=%%u&   set ihi=%%v
   
   
 
  rem for /f  " delims="  %%u in ('echo:%yturl%^|sed -e "s/-I  *\([0-9][0-9]*:[0-9][0-9]*\) *//g;           "') do      set yturl=%%u
    
    
 
  set "url_original=%yturl%"
   
  call :yturl
  2>&1 set force|colorit
  call cdtt %yt_download_dir%\
 
    
  for %%a in ("%yturl: =" "%" ) do if "%%~a" neq "" ( 
    rem only meaningful for the last item of yturl
    if exist "%%~a" (set "yturl=%%~dpnxa") else set  "yturl=%%~a"
  )
  echo        yturl=%yturl%|colorit lightpurple
 
 
 
 
 
 
 
 
 
 
 
  rem set yturl=-I 3:5  c:\users\%username%\23.txt

  rem yturl is assumed a youtube playlist url , use it to generate  a targettempdir
  set targettempdir=
  echo before :find4 , yturl=%yturl%  
  pushd 
  call cdtt %yt_download_dir%\\youtubetemp
    
  set yturl_maybe=
  if not exist "%yturl%"  echo NO exist "%yturl%" |colorit 
  if not exist "%yturl%"  call :find4& goto    :notexist_yturl_As_file
    
   
  set "yturl_bak=%yturl%"
  set /p yturl_maybe=<"%yturl%"
  set "yturl=%yturl_maybe%"
  if "%yturl:~0,1%" neq ";" echo please make sure to add a line as first line , start with ";" char , and with some random string as this file 's UID, like this ;myuideAXBSDBSDB , in     %yturl_bak%, and try again !&goto :eof
  set  yturl|colorit lightblue
  call :find4
  set "yturl=%yturl_bak%"
     

 




 
  if /i "%yturl%" neq "mpltest"  (
    call :raddr-playlist.txt
    echo call parseinterval %*|colorit
    call parseinterval %*
    if defined interval_Acc call set interval_Acc=%%interval_Acc: =: /c:^^^^%%
    rem add the final colon char
    if defined interval_Acc  call set "interval_Acc=%%interval_Acc:~2%%:"
    2>&1 set interval_Acc|colorit green
 
    
    
  )
    

     
:notexist_yturl_As_file
  echo in :mpl :notexist_yturl_As_file cd=%cd%|colorit lightpurple
 
  set targettempdir
        
  md %targettempdir%

     
  if   exist "%yturl%"  if defined interval_acc if not exist "%targettempdir%\raddr-playlist_temp.txt"  type  "%yturl%"     | findstr /n .*   |  findstr /r %interval_Acc%  >%targettempdir%\raddr-playlist_temp.txt
  if   exist "%yturl%" if not defined interval_acc if not exist "%targettempdir%\raddr-playlist_temp.txt"  copy /y "%yturl%" %targettempdir%\raddr-playlist_temp.txt
  if  not exist "%yturl%" if not exist "%targettempdir%\raddr-playlist_temp.txt"  echo:%yturl%;MANUALLY echo>%targettempdir%\raddr-playlist_temp.txt
   
    
  echo: BBBBBBBBBBBBBBBBBBBBBBb

    
 
   
   
   
   
   
 
   
   
   
  echo md %targettempdir%
  if not exist " %targettempdir%" md %targettempdir%
 

   
   
  rem goto :eof
  call :m1m7
  echo call :m1m7 END
  dir %cd%\%targettempdir%\raddr-playlist_temp.txt||echo not found    dir %cd%\%targettempdir%\raddr-playlist_temp.txt|colorit
    
  del 5.txt
  set ztest5=
    
  call :m_title
    
    
    
    
  if 1==0 TODO:  we can add an 'flat' switch , since yt-dlp can accept multiple yt-urlid,  so if , say ,  the current task is only for printing the titles 
  if 1==0     in this case , we can concat all the urlids , into a string , separate by space,  and use  a single line yt-dlp command
  if defined flat  ....
    
    
    
  for /f  "tokens=1,2,* delims=;= " %%t in ('findstr /l /n /c:"youtube.com/watch" /c:V:\    %cd%\%targettempdir%\raddr-playlist_temp.txt') do (
    echo:%%t=%%u;%%v|colorit lightpurple
    set flag1=
    set flag2=
              
              
    rem check if alreadydown in current targettempdir
    rem  if not defined flag1 echo dir  /b %cd%\%targettempdir%\*%%u*.webm %cd%\%targettempdir%\*%%u*.mkv %cd%\%targettempdir%\*%%u*.mp4 
    if not defined srt if not defined flag1 2>nul dir  /b %cd%\%targettempdir%\*%%u*.webm %cd%\%targettempdir%\*%%u*.mkv %cd%\%targettempdir%\*%%u*.mp4|   2>nul  findstr  /i /r /v  /c:"\.f[0-9][0-9][0-9]\." /c:"\.temp\."  &&(
      set flag1=1 
      <nul set/p=   ALREADY_LOCAL  [if you are wanting to down a different resolution ,,please manually move these files out of %cd%\%targettempdir% ] :
      dir  /b %cd%\%targettempdir%\*%%u*.webm %cd%\%targettempdir%\*%%u*.mkv %cd%\%targettempdir%\*%%u*.mp4|colorit green
                    
      set dummy=
    )
              
    rem check if alreadydown in log2.txt
    echo:
    if not defined forcedownload if not defined srt if not defined flag1 echo find "%%u" %~dpn0_history_log2.txt 
    if not defined forcedownload if not defined srt if not defined flag1 find "%%u" %~dpn0_history_log2.txt&&(
      set flag1=1 
                        
      echo ALREADY in the  find "%%u" %~dpn0_history_log2.txt result above :|colorit green
                      
      set dummy=
    )
   
   
   
   
    rem for /f  "delims=" %%f  in (5.txt) do if not defined ztest5 set ztest5=%%f
    rem ---------------------------
    rem also ,add this only is also ok to so i can use ctrl+c to bail out this batch in this forloop
    if 1==1 if not exist 5.txt echo: 2>5.txt
    if 1==1   for /f  "delims=" %%f  in (5.txt) do if not defined ztest5 set ztest5=%%f
    rem ---------------------------
      
      
 
               
               
               
    if not defined flag1 (
      rem (echo press Ctrl+C+X to exit this for loop !&                 echo       NEED DOWNLOAD:      %%u)|colorit yellow
                  
      call echo call %%m1_cmd%%  %%u 
      if not defined doreal call echo set doreal=1 to call m1_cmd  %%u
      if defined doreal if defined desc call echo       CALL call %%m1_cmd%% --skip-download --write-description   https://www.youtube.com/watch?v=%%u|colorit lightpurple
      if defined doreal if defined desc call %%m1_cmd%% --skip-download --write-description   https://www.youtube.com/watch?v=%%u
      if defined doreal if defined mp4  call echo       CALL call %%m1_cmd%%  https://www.youtube.com/watch?v=%%u|colorit lightgreen
      if defined doreal if defined mp4 call %%m1_cmd%%  https://www.youtube.com/watch?v=%%u
      if defined doreal if defined srt call echo       CALL call %%m1_cmd%% --sub-lang %lang%  https://www.youtube.com/watch?v=%%u|colorit lightblue
      if defined doreal if defined srt call %%m1_cmd%% --sub-lang %lang%  https://www.youtube.com/watch?v=%%u
    )
             
             
             
             
    call :displog              
              
              
              
  )
              
   
  )
  rem set cc=0&for %%a in (%targettempdir%\*.*) do set /a cc+=1
   
  rem if targettempdir is empty , delete it
  echo rd %targettempdir%|colorit
  rd %targettempdir%
  popd

  goto :eof
   
   
:pl_item_present
  set ret=0
   
  for %%u in ()
   
   
   
   
:pl_item_present_end
  >nul 2>nul set /a 3/ret
  goto :eof
   
   
 
 
    
 

  goto :eof
  rem goto :disp   for :workbasic 's end
 









         
:raddr-playlist.txt
  if not defined yt_playlist echo in :raddr-playlist.txt %*
  if defined yt_playlist echo in :raddr-playlist.txt %*|colorit lightblue
  if defined yt_playlist >nul findstr /l /c:youtubeplaylist ".\%targettempdir%\raddr-playlist.txt"|| (
 
    rem call yt-dlp --skip-download -I 1:1  --print "%%(playlist_count)s  %%(playlist_uploader).16s %%(playlist_uploader_id)s %%(playlist_title).66s youtubeplaylist[%%(playlist_id)s]"   %yturl%   |tee -a ".\%targettempdir%\raddr-playlist.txt"
    echo yt-dlp --skip-download --print "%%(original_url)s;     %%(playlist_uploader)s %%(playlist_uploader_id)s %%(playlist_title)s  %%(uploader).13s %%(uploader_id)s  ---- [%%(id)s] [%%(upload_date)s]%%(title)s  "  --flat-playlist %yturl% ^|prefix youtubeplaylist  ^|tee -a "%cd%\%targettempdir%\raddr-playlist.txt"
    call yt-dlp --skip-download --print "%%(original_url)s;     %%(playlist_uploader)s %%(playlist_uploader_id)s %%(playlist_title)s  %%(uploader).13s %%(uploader_id)s  ---- [%%(id)s] [%%(upload_date)s]%%(title)s  "  --flat-playlist %yturl% |prefix "youtubeplaylist " |tee -a ".\%targettempdir%\raddr-playlist.txt" >nul
    type  ".\%targettempdir%\raddr-playlist.txt" |head -n 10|findstr .*
    call findstr /n .* ".\%targettempdir%\raddr-playlist.txt" |tail -n 10 |findstr .*
    set dummy=
  )
  goto :eof
 
 
 
 
 
 
 
 
 
:displog2_template
  
  set targettempdir=__my_dlp\rand4874
  v:
  cd v:\udc64x\youtubetemp
 
  echo in :displog2 targettempdir=%targettempdir% , args=%*
  set fail=
  set disp2sw=disp domove1
  for %%a in (%disp2sw%) do set %%a=
  echo set    %disp2sw% to 1 to  do the real work, by call  displog2  %disp2sw%
  for %%a in (%*)  do set %%a=1
  for %%a in (%*)  do set %%a

  if defined domove1 (
    echo calling domove1
    2>nul >nul call  :do_move_1 callwork 
 
    echo ...DONE
  )
  



  goto :eof
 
 
 
 
 
 
:displog
  echo in :displog targettempdir=%targettempdir%
  for /f "delims="   %%a  in ('2^>nul dir /aa /b /s %targettempdir%\*.webp %targettempdir%\*.jpg %targettempdir%\*.desc*     ') do (
    rem <%~sdpnx0 set/p dummy=   this might grow too long
    rem <%~sdpnx0 set/p dummy=%date% %time% %yt_playlist% "%url_original%"   Sz:%%~za ; NXA: %%~dpnxa ;  |colorit lightpurple
    <%~sdpnx0 set/p dummy=%date% %time% %yt_playlist% "%url_original%"   Sz:%%~za   ; >>%~dpn0_history_log2_others.txt
    echo "%%~nxa">>%~dpn0_history_log2_others.txt
    attrib -a "%targettempdir%\%%~nxa"
  )
 
 
 
  echo in :displog PART2 targettempdir=%targettempdir%
  if not defined myresult_size set myresult_size= 
  for /f "delims="  %%a in ('2^>nul dir /aa /b  /s %targettempdir%\*.webm %targettempdir%\*.mkv %targettempdir%\*.mp4^|findstr  /i /r /v  /c:"\.f[0-9][0-9][0-9]\." /c:"\.temp\." ') do (
    set fail=
  
    rem if not defined myresult_size set myresult_size=%%~za - with a space char in the end 
   
    <%~sdpnx0 set/p dummy=%date% %time% %yt_playlist% "%url_original%"   Sz:%myresult_size:~0,17%   ; >>%~dpn0_history_log2.txt||set fail=mp4 1
    echo "%%~nxa">>%~dpn0_history_log2.txt||set fail=mp4 2
  
 
    if defined fail set yt=
  
  
    attrib -a "%targettempdir%\%%~nxa"&&(
      set dummy=
 
    )||(
      set dummy=
      echo attrib -a "%targettempdir%\%%~nxa" FAIL|colorit 
    )
  )
   
  echo in :displog PART3 targettempdir=%targettempdir%
      
      
  rem cmd .exe soft issue , like the 'title' command  - keep in mind the string myresult_size can be too long, in this case '<nul set/p=  .....  >>%~dpn0_history_log2_srt.txt' will not working . !
  rem also : sometimes 
      
  if not defined myresult_size set myresult_size= 
  for /f "delims="  %%a in ('2^>nul dir /aa /b  /s %targettempdir%\*.srt %targettempdir%\*.vtt^|findstr  /i /r /v  /c:"\.f[0-9][0-9][0-9]\." /c:"\.temp\." ') do (
 
 
 
    set fail=
    rem if not defined myresult_size set myresult_size=%%~za  - with a space char in the end , but we are in a forloop !

    <%~sdpnx0 set/p=%date% %time% %yt_playlist% "%url_original%"   Sz:%myresult_size:~0,17%   ; >>%~dpn0_history_log2_srt.txt||set fail=srt 1
    echo "%%~nxa">>%~dpn0_history_log2_srt.txt||set fail=srt 2
  
 
 
 
 
    attrib -a "%targettempdir%\%%~nxa"&&(
      set dummy=
      rem    echo attrib -a "%targettempdir%\%%~nxa" SUC 
    )||(
      set dummy=
      echo attrib -a "%targettempdir%\%%~nxa" FAIL|colorit 
    )
 
  )
 
 
  echo in :displog PART4 targettempdir=%targettempdir%
      
      
  rem cmd .exe soft issue , like the 'title' command  - keep in mind the string myresult_size can be too long, in this case '<nul set/p=  .....  >>%~dpn0_history_log2_srt.txt' will not working . !
  rem also : sometimes 
      
  if not defined myresult_size set myresult_size= 
  for /f "delims="  %%a in ('2^>nul dir /aa /b  /s %targettempdir%\*.jpg %targettempdir%\*.webp^|findstr  /i /r /v  /c:"\.f[0-9][0-9][0-9]\." /c:"\.temp\." ') do (
 
 
 
    set fail=
    rem if not defined myresult_size set myresult_size=%%~za  - with a space char in the end , but we are in a forloop !

    <%~sdpnx0 set/p=%date% %time% %yt_playlist% "%url_original%"   Sz:%myresult_size:~0,17%   ; >>%~dpn0_history_log2_jpg.txt||set fail=jpg 1
    echo "%%~nxa">>%~dpn0_history_log2_jpg.txt||set fail=jpg 2
  
 
 
 
 
    attrib -a "%targettempdir%\%%~nxa"&&(
      set dummy=
      rem    echo attrib -a "%targettempdir%\%%~nxa" SUC 
    )||(
      set dummy=
      echo attrib -a "%targettempdir%\%%~nxa" FAIL|colorit 
    )
 
  )
  goto :eof
 
:disp
  echo  in :DISP %* , cd=%cd%
  1>&2  echo in :DISP %*, cd=%cd%

  set yt_finish=0
 
  set yt_finishtime=%date% %time%
  echo dir /aa /b %targettempdir%\*.webp %targettempdir%\*.jpg %targettempdir%\*.desc* 
  dir /aa /b %targettempdir%\*.webp %targettempdir%\*.jpg %targettempdir%\*.desc*|findstr /n .*|tail -n 7 |findstr .*
 
  rem once an soft issue : i missed the * in the  %targettempdir%\*.desc* !
  call :displog
 
  set yt_finish=1
  if not defined myresult_mp4 set yt_finish=0 not def myresult_mp4
  rem if defined myresult_maybe_part set yt_finish=0 myresult_maybe_part
  if defined yt_playlist set yt_finish=0 DEFINED YT_PLAYLIST, SO DO not CALL DO_MOVE_1
 
  call :raddr-playlist.txt

 
 
 
 
 
 
 
  rem if not defined yt_playlist if  not defined mp4 if  defined srt set yt_finish=1 you are using 'youtube srt ....' , even it is failed. so do the move, 
  set yt_finish
  
             
  >nul 2>nul set /a 3/yt_finish&&ren ".\%targettempdir%\raddr.txt" done.raddr.txt

  
  
  
   
:disp_dorealmove
  echo on 
  >nul call :do_move_1 callwork_Srt
  if not defined yt_playlist if  defined myresult_mp4 call :do_move_1 "" *raddr.txt
 
  
  if   defined yt_playlist call :do_move_1 callwork
 
  echo off
:disp_YT_title
 
  echo :in disp_YT_title  %* cd=%cd%
  
  if defined yt_playlist for /l %%b in (1 1 3) do echo youtube playlist , files prepared at :"%cdtemp%\youtubetemp\%targettempdir%"
 
 
  rem for compatibility reason , these vars are also updated :
  set myaddr2=%yturl%
 
  if defined myresult_mp4 set "myresult_mp4=%myresult_mp4:"=%"

  rem  myresult_mp4 can hold 8136 chars , 
  if defined myresult_mp4 (
    set "myresult_mp4=%myresult_mp4:~0,1350%"
  )
  if defined myresult_mp4 (
    call set "myaddr2=%%myresult_mp4%%"
  )


  REM THERE IS A LENGTH LIMIT FOR 'title' 
  %echo% CCC  SET TEST YT FINISH


:disp_end
:disp_YT_title_end
  echo in :disp_YT_title_end  cd=%cd%
  >nul 2>nul set /a 3/yt_finish&&(
    set dummy=
  )
  >nul 2>nul set /a 3/yt_finish
  goto :eof


 
















  rem for   reason , these vars are also updated :
:testremain

  for %%a in (%targettempdir%\*.part        %targettempdir%\*.part-frag*        %targettempdir%\*.f???.*        %targettempdir%\*.temp.*        ) do set testremain=%%a
  set seen_testremain=
  for %%a in (%targettempdir%\*.part        %targettempdir%\*.part-frag*        %targettempdir%\*.f???.*        %targettempdir%\*.temp.*        ) do  for /l %%b in (1 1 30) do if not defined testremain[%%b] if not defined seen_testremain set testremain[%%b]=%%a&set seen_testremain=1
                  
                  
  if defined testremain ( 
                                     
    set "yt_finish_info=%testremain[1]%"
    set yt_finish_info
  )
  goto :eof





:yturl
 

 
  if "%url_original%" equ  "call yturl"  set "url_original=https://www.youtube.com/watch?v=0sKuP2snb_4&todaydate=20241024$$"
  rem echo   set url_original 

 


  call :yturl_rem&&(set dummy=echo call :yturl_rem SUC ) ||echo call :yturl_rem fail

  rem WE NEED TO REGULARIZE yturl BY substractING EXTRA SPACE on its end , for :youtube_detect_alreadydown !
:yturl_r
  rem  :yturl_r is for assigning the  url_nocall_XXX vals , 
  
  rem 'youtube force  "sdfasfds" ' will : 
  rem urltest=force "sdfasfds"
  rem url_nocall=force "sdfasfds"
  rem url_nocall_nofirst="sdfasfds"
  rem url_original=force sdfasfds
  rem 
  rem 
  rem 
  rem url_lastused=yt-dlp  --skip-download     --no-mtime -N 4   -k  -o ".\.\__my_dlp\rand4979\%(uploader).20s%(uploader_id).20s ---[%(upload_date)s][ %(id)s ][360]--- %(title).52s[m9].mp4"  --write-thumbnail    --no-write-subs     -N 1   --sleep-subtitles 3        sdfasfds
  rem 
  if not defined yturl goto  :callyturl_tok
  
 
  
 
  if "%yturl:~0,1%"==" " set "yturl=%yturl:~1%"&goto :yturl_r
  if "%yturl:~-1%"==" " set "yturl=%yturl:~0,-1%"&goto :yturl_r
  if "%yturl:~-1%"=="?" echo last char of yturl is ?|colorit
  if "%yturl:~-1%"=="?" set "yturl=%yturl:~0,-1%"&goto :yturl_r
 
  set dummy= after in :yturl_r
 
  if not defined yturl goto  :callyturl_tok
  if defined yturl set "yturl=%yturl:[=%" 

  if defined yturl set "yturl=%yturl:]=%" 
  
  
  set yaddr_detect_tok=
  
  set dummy=echo ASSERT : There is no ^" and ^& in yturl

  if not defined url_nocall_nofirst set "yaddr_detect_tok=%yturl%" 
  if   defined url_nocall_nofirst for /f "delims="  %%a in ('   forwild %yturl:&=^&%  ') do   (
  
    set yaddr_detect_tok=%%~a
  )
:echo_yaddr_detect_tok
:callyturl_tok
  call :yturl_tok||goto :yturl_eof
:yturl_eof
 
  1>nul 2>nul  call len yturl_len yturl
 
  set postfix_ad=
  if %yturl_len% geq 10 if %yturl_len% leq 13 set postfix_ad=ytad
  goto :eof










:yturl_rem
  rem  :yturl_rem is for parse out the cmd line switches 
  %echo% in :yturl_rem  









  rem WE NEED TO REGULARIZE yturl BY ADDING EXTRA SPACE TO ITS END !
 
  set "yturl=   %url_original%   "
 
  
  call :yturl_tok&& (echo  call :yturl_tok suc -  &set dummy=)|| (echo  call :yturl_tok fail -  goto :eof & goto :eof)
 
 
  rem TODO:  finddelay can support space in the string find , so         can do the work: 
  rem set target= apple banana orange
  rem call finddelay target apple --- will return suc
  rem call finddelay target "apple"  --- will return suc
  rem call finddelay target "apple  "   --- will return fail

 
  if defined targettempdir   echo  targettempdir is defined - Manually  set "targettempdir=" to disable that;  keep in mind : targettempdir is defined may indicate raddr.txt is exist from the last download, so your current download 's  yturl may not be recorded ; you can download, but the file 's location may stay in the targettempdir.  
  for %%a in (  nohead yt_playlist srtonly desc mp4 srt yt_mark yt_audioonly yt_jpgonly m8 m9 m6 m7 audioonly jpgonly  noplayliststart raddr-playlist  videoonly   mp4only  nosub nosubs  ) do if defined %%a echo %%a is DEFINED ! Manually      set "%%a="        to disable that in you do not need that  




  if defined yturl if /i "%yturl%"  neq "%yturl:call =%"  set forcedownload=1
  if defined yturl if /i "%yturl%"  neq "%yturl:force =%"  (set forcedownload=1) else set forcedownload=
 
 
 
  if defined yturl if /i "%yturl%"  neq "%yturl:audioonly =%"  (set forcedownload=1&set m8=1&set audioonly=1)  else set m8=&set audioonly=
  if defined yturl if /i "%yturl%"  neq "%yturl:jpgonly =%"  (set forcedownload=1&set m9=1&set jpgonly=1)  else set m9=&set jpgonly=
 
  if defined yturl if /i "%yturl%"  neq "%yturl:raddr-playlist =%"  (set raddr-playlist=1) else set raddr-playlist=

  if defined yturl if /i "%yturl%"  neq "%yturl:srt =%"  ( set /a srt=1) else set srt=
  if defined yturl if /i "%yturl%"  neq "%yturl:nohead =%"  ( set /a nohead=1) else set nohead=
  if defined yturl if /i "%yturl%"  neq "%yturl:desc =%"  ( set /a desc=1) else set desc=
  if defined yturl if /i "%yturl%"  neq "%yturl:mp4 =%"  ( set /a mp4=1) else set mp4=
  if defined yturl if /i "%yturl%"  neq "%yturl:m10 =%"  ( set /a m10=1) else set m10=
  if defined yturl if /i "%yturl%"  neq "%yturl:sim =%"  ( set /a sim=1) else set sim=
  if defined yturl if /i "%yturl%"  neq "%yturl:list =%"  ( set /a list=1) else set list=
 
  if not defined srt if not defined desc if not defined mp4 if not defined comments if not defined jpg if not defined jpgonly set mp4=1&set /a srt=1&set /a desc=1
   
  rem echo %*|grep "\bsrt\b" &&(set forcedownload=1&set /a srt=1)||set srt=
  rem echo %*|grep "\bdesc\b" &&(set forcedownload=1&set /a desc=1)||set desc=
  rem echo %*|grep "\bmp4\b" &&(set mp4=1)||set mp4=



:yturl_rem_5
  if not defined mancall set "bak_yturl=%yturl%"
  
  rem add a space char to the end of yturl
  set "yturl=%yturl% "
  rem echo set yturl
  rem if not defined yt_reservedkw[%%~a]
 
  for %%a in (
    %ytflags%
  )    do  (call set "yturl=%%yturl: %%~a = %%"
 
  )

  call :yturl_last

  echo set yturl
  set yturl
  
  
  
  goto :eof



:yturl_last
 
  set yturl_last=
  set tempgrow=
  set "yturl_temp=%yturl:"=%"
  set "yturl_temp=%yturl_temp:?=ASKCHAR%"
 
 
 
 
  set mlprefix=
  for %%a in ("%yturl_temp: =" "%" ) do (
 
    for /f "tokens=1* delims=:"   %%b in ("%%~a") do ( 
      if /i "%%~b" equ "prefix"    set "mlprefix=%%~c jcxprefix "
    
      if  /i  not "prefix" equ "%%~b" call :tempgrow
    )
            
    set "yturl_last=%%~a"
 
 
  )
  rem echo ccc|colorit 
  set "yturl_last=%yturl_last:ASKCHAR=?%"
  set mlprefix
  set yturl_last
  rem set "yturl=%tempgrow:ASKCHAR=?%"
  set "yturl=%yturl_temp:ASKCHAR=?%"
    
  set yturl|colorit green
  goto :eof


:tempgrow
  for %%z in (1)  do  set "tempgrow=%tempgrow%    %%~a"
  goto :eof

:yturl_tok
  rem  :yturl_tok :  if yturl is only space , ret 0; otherwise 1.
  if not defined yturl (%echo% in :yturl_tok fail%colorcmd2%)&set /a 3/0&goto :eof
 
  if   defined yturl if "%yturl: =%%yturl: =%"=="" (%echo% in :yturl_tok fail%colorcmd2%)&  set /a 3/0&goto :eof

  >nul 2>nul set /a 3/1

  goto :eof




















:latestlog
  set cc=0
  for /f "delims=" %%a in   (%~sdpn0_history_log2.txt) do set /a cc+=1
  set /a cc-=10
  if "%cc%" geq "1" for /f "skip=%cc% delims=" %%a in   (%~sdpn0_history_log2.txt) do echo:%%a



  goto :eof




























 

:iniparams
 
 
  set morelang1=zh-hans,zh-CN,zh-Hans-zh-CN,,zh-TW,zh-hans-en,,zh-Hans-zh,,zh-Hans-zh-Hans,,zh-Hans-zh-Hant,
  set ret=1

  rem echo no set targettempdir=
  rem set yturl=
  set yturl_regex=
  set myaddr2=


  rem if not defined mycondaprepare call mycondaprepare.cmd >nul&set mycondaprepare=on
  if not defined resolution set  resolution=360


  for /l %%a in (0 1 9) do if /i "%~1"=="mydlp%%a" (
    set temp_youtube=__my_dlp%%a

  )

  rem    for /l %%a in (0 1 9) do if /i "%~1"=="mydlp%%a"...

 
 
  set "yturl=%url_original%"
  if not defined yturl set /a 3/0&echo:&echo youtube.cmd:EMPTY ARGs&echo: &set ret=0& goto :iniparams_end1
  call :yturl  || (set /a 3/0&echo:&echo youtube.cmd:EMPTY ARGs&echo: &set ret=0&goto :iniparams_end1)

  rem echo;
  rem echo;///////////////////////////////
  rem if not defined resolution set resolution=360



  set /a resomin=resolution-50



  
  

  

  rem set skipdownload=






  rem             call :resume_helper1     >nul 2>nul


   
:iniparams_end1
:iniparams2
  rem    set myresult_mp4=
  rem echo no set  targettempdir=

  >nul 2>nul set /a 3/ret

  goto :eof


:yaddr
  %echo% in :yaddr 
  set ret=1
  set yaddr=
 
  set lastitem=
  set firstitem=
  set item=


  for /l %%a in (0 1 9) do if /i "%~1"=="mydlp%%a" set ret=0&goto :yaddr_end1

  set yt_delim= -- 
 
 
 
 
  for /f  "delims=" %%u in ('forwild2 %*')   do (
    if not defined firstitem  set firstitem=%%u
    call set lastitem=%%item%%
    set item=%%u


    if /i "%%~u"=="srt" set srt=defined&set item=--skip-download
    if /i "%%~u"=="subs" set srt=defined&set item=--skip-download

    for %%v in (force           ) do if /i "%%~u"=="%%v" set item=


    if /i "%%~u"=="https://www.youtube.com/watch?v" set item=
    if /i "%%~u"=="https://www.youtube.com/playlist?list" set yt_delim==

    call set yaddr=%%yaddr%% %%lastitem%%
    rem set yaddr=https___www.youtube.com_watch_v_%%u
  )


 
 
  set lastitem=%item%
 
 
  set yaddr=%yaddr%%yt_delim%%lastitem%
  if defined yaddr set yaddr=%yaddr:[=%
  if defined yaddr set yaddr=%yaddr:]=%


  if exist "%~sdp0\--skip-download"    set yaddr=--skip-download    %yaddr%
 

  echo ccc

  SET YADDRTEST=%yaddr:skip-download=%
  if defined  YADDRTEST  SET YADDRTEST=%yaddrtest:--=%
  set testcc=0
  for   /f "tokens=1 delims= "  %%a in  ("%YADDRTEST%") do set /a testcc+=1
  >nul 2>nul set /a 3/testcc||(@echo;
  echo YOUTUBE URL PART IS EMPTY%colorcmd%
  set ret=0

  )

  rem if defined yaddr set "yaddr=%yaddr:https://www.youtube.com/watch?v =https://www.youtube.com/watch?v=%"
  echo;
  echo;
  echo ddd


:yaddr_end1

  >nul 2>nul set /a 3/ret
  rem write your phony here
  rem write your phony here

  goto :eof



:find4
:yt_detect_resume
  1>&2 echo in :yt_detect_resume %*
  echo in :yt_detect_resume %*
:yt_gen_targettempdir
:yt_targettempdir
 

 
  rem if not defined yturl echo not defined yturl and lastitem&set targettempdir=.\__my_dlp\rand588&set targettempdir&goto :eof
  if not defined temp_youtube set temp_youtube=.\__my_dlp
  if "%yturl%"=="$yturl$" set yturl=
  if "%targettempdir%"=="$targettempdir$" set targettempdir=
  rem if not defined targettempdir echo    , not defined targettempdir , gen a new|colorit green
  
  
  
  rem --- use the condition '  if not defined targettempdir if not defined yturl'  to skip the findstr , only for purpose of :yt_gen_targettempdir
  if not defined targettempdir if not defined yturl call cdtt %yt_download_dir%\\youtubetemp
  if not exist .\%temp_youtube% md .\%temp_youtube%
  if   defined targettempdir echo defined targettempdir|colorit
  if not defined targettempdir if not defined yturl call cdtt %yt_download_dir%\\youtubetemp &goto :simpfolder1.1
  if not defined targettempdir if not defined yturl goto :simpfolder1.1
  set targettempdir=
  set ret=1


 

 
  %echo% in :rem cont download the unfinished :
 
 
  set pfixtemp=
 
 
 
  1>&2 echo                  ---------------- or MAYBE YOU half finish on -----------------:
 
  if not defined  yaddr_detect_tok set "yaddr_detect_tok=%yturl%"


  for %%u in  (raddr.txt raddr-playlist_temp.txt )  do echo  ----- findstr   /s /l  /x   /c:"%yturl%"  /c:"%yaddr_detect_tok%"   %temp_youtube%\%%u &for /f   "tokens=1* delims=:"  %%x in ('findstr   /s /l  /x   /c:"%yturl%"  /c:"%yaddr_detect_tok%"   %temp_youtube%\%%u  ') do (
 
    echo FOUND   %%x:             %%y|colorit lightblue
    for /f   "delims="   %%u in  ("c:\%%x")  do  ( 
      %echo% in INNNNNNNN for
      rem echo pu is .\%%~pu
      if not defined targettempdir set  "targettempdir=.\%%~pu"
 
     
    )
 
    goto   :finishfor1
  )

 
  goto   :finishfor1

:finishfor1
 
 
  %echo% in :finishfor1 1>&2
 
 
  if defined targettempdir if exist "%targettempdir%" goto :simpfolder2
:simpfolder
 
  set testvar=1000
:simpfolder1
  set takethis=
 

:simpfolder1.1
 
 



  rem or do it more aggressively :  do if not exist ".\%temp_youtube%\rand%%a\raddr.txt"  for %%b in (".\%temp_youtube%\rand%%a\*.*") do if "%%~nxb" neq "done.raddr.txt" move /y "%%~b"   .\%temp_youtube%
  for /l %%a in (5000 -1 1000) do if not exist ".\%temp_youtube%\rand%%a\*raddr.txt"  if not exist ".\%temp_youtube%\rand%%a\*.desc*"   if not exist ".\%temp_youtube%\rand%%a\*.web*"  if not exist ".\%temp_youtube%\rand%%a\*.vtt"  (
    echo %date% %time% del /q ".\%temp_youtube%\rand%%a\done.raddr.txt">>".\%temp_youtube%\rand%%a\log.txt"
    del /q ".\%temp_youtube%\rand%%a\done.raddr.txt"
    set "targettempdir=.\%temp_youtube%\rand%%a"
    goto :simpfolder2
  )
  if not defined targettempdir set "targettempdir=.\%temp_youtube%\rand700"&goto :simpfolder2


:simpfolder2
 
  1>&2        echo                  -------------------------------------------------------
 
  set targetno=%targettempdir:*rand=%
  >nul 2>nul set /a 3/ret
  goto :eof












:DO2
  %echo% in :DO2  for  :yt_detect_resume
  set temp_youtube=%1
  rem set targettempdir=__my_dlp\rand9002
  call :yt_detect_resume %yturl%







  goto :eof









:DO3
  %echo% in :DO3  

  rem set  targettempdir
  rem set  targettempdir_copy=%targettempdir%
  rem set  targettempdir%colorcmd%
  if not exist "%targettempdir%" md "%targettempdir%"
  if not exist "%targettempdir%" md "%targettempdir%"
  if not exist "%targettempdir%" (  echo MD fails on md "%targettempdir%"%colorcmd% red
  echo MD fails on md "%targettempdir%"%colorcmd% blue
  echo MD fails on md "%targettempdir%"%colorcmd% red
  cmd /k
  pause
  )
 

  if not defined targettempdir (
    echo ".\YOUtube_CMD--TARGETTEMPDIR is not defined.  EXIT"&goto :eof
    echo ".\YOUtube_CMD--TARGETTEMPDIR is not defined.  EXIT"
  )
 
  rem  //if  defined yt_from_resume    , then need not write raddr.txt twice. 
 
:raddr.txt
  echo in :raddr.txt 
 
 
  rem if   exist "%targettempdir%\raddr.txt"  echo  exist "%cd%\%targettempdir%\raddr.txt" |colorit green
  if  not exist "%targettempdir%\raddr.txt"  echo  NOT exist "%cd%\%targettempdir%\raddr.txt" - NEED CREATE>%mycongrp1%


 
  for %%a in ( "%targettempdir%\raddr.txt") do  set raddr_size=%%~za
  if not defined raddr_size set raddr_size=0
  set raddr_size
  if "%raddr_size%" neq "0" goto :eof




  set line=
  set test=
  echo in :raddr.txt  , will call :yturl_last
  call :yturl_last
  for /f "tokens=1,2 delims==" %%a in ("%yturl_last%") do (
 
 
    echo:%yturl_last%>>"%targettempdir%\raddr.txt"
    echo:%%b>>"%targettempdir%\raddr.txt"
 
  )
 
 



  echo:      2>>"%targettempdir%\raddr.txt"
  
  goto :eof

 





:find2
:yaddr_detect_alreadydown
  echo in :yaddr_detect_alreadydown
 
  %echo% in :yaddr_detect_alreadydown  
  for %%a in (list nohead comments) do if defined %%a set yttsprefix=&goto :eof
  set "yaddr_detect_tok=%yaddr_detect_tok%"



 






  rem 1>&2 set yaddr_detect_tok
  if not defined yaddr_detect_tok goto :eof
  rem echo      "%%^*" IS USED AS SEARCH KW HERE , BECAUSE   %%^* IS WRITTEN INTO "%~dpn0_history_log2.txt" "%~dpn0_history_log2.01.txt" 



  set ret=0
  set hit=0
  set yt_fstr_url=
  set yt_fstr_last=
  if not defined yt_fstr_cc (set yt_fstr_cc=1000)
  set /a yt_fstr_start=yt_fstr_cc
  REM  ------------------------  is printed first , 

  if not exist "%~dpn0_history_log3.txt" echo ACCESS ALREADY DOWNLOAD:>>"%~dpn0_history_log3.txt"
  if not exist "%~dpn0_history_log2_phony.txt"  echo: 2>"%~dpn0_history_log2_phony.txt"
  rem echo :9 eee




 
 
  rem call      echo    call findstr /l /c:"%%yaddr_detect_tok%%" "%~dpn0_history_log2.txt"   "%~dpn0_history_log2_ansi.txt"     "%~dpn0_history_log2_ansi_to_utf8.txt"  "%~dpn0_history_log2.01.txt"  "%~dpn0_history_log2_phony.txt" 
  set find2_url= find /i "%yaddr_detect_tok%" "%~dpn0_history_log2.txt" C:\users0_b\myb\ayt\aytdlp\youtube_history_log2_srt.txt
  rem set clorfile=' find /i "%yaddr_detect_tok%" "%~dpn0_history_log2.txt"    ^|findstr /l /i /v /c:log2'
  set clorfile= '2^>nul grep -F -e "%yaddr_detect_tok%"      "%~dpn0_history_log2_ansi_to_utf8.txt"  "%~dpn0_history_log2.01.txt"  "%~dpn0_history_log2_phony.txt" "%~dpn0_history_log2.txt" ^|tail -n 10 ^|sed -e "s/^.*\.txt://"^|findstr .*'
  rem echo use 'set clorfile' to
    
  rem ---for this : sed -e "s/^.*\.txt://"  --- keep in mind that if an caret char is in doublequotes , then in this assign-val clause , we do not need to double the count of it , 
  set clorfile2= '2^^^>nul grep -F -e "%yaddr_detect_tok%"      "%~dpn0_history_log2_ansi_to_utf8.txt"  "%~dpn0_history_log2.01.txt"  "%~dpn0_history_log2_phony.txt" "%~dpn0_history_log2.txt" ^^^|tail -n 10 ^^^|sed -e "s/^.*\.txt://"^^^|findstr .*'
   
  set maybe_already_banner=
  rem   echo                  ----------------MAYBE YOU ALREADY DOWNLOAD-----------------:
          
  set hit=0
  set qhit=1
  set yt_fstr_last=
  set yt_fstr_local=
  set yt_f_colored_once=
          
  set findcc=10
  rem str /l /c:
           
  rem  ^|head -n 200  -- for very long result >6000 , cmd.exe may be slow to respond, 
  rem ^|lineno reverse
          
          
          
          
          
 
          
          
  rem ^|findstr /l /i /v /c:log2
  for  /f  "delims=" %%x in (   %clorfile2%)  do   set /a hit+=1&set yt_fstr_local=%%x&(if defined yt_fstr_local if not defined forcedownload call title AD:   %%yt_fstr_local:~2,27%% - "%%yt_fstr_local:*sz:=%%"||call title AD:t:   %%yt_fstr_local:~2,27%% - "%%yt_fstr_local:~-45%%" )&(
                   
    rem  >nul 2>nul set /a 3/findcc||goto :find2_find_end
          
    >nul 2>nul set /a 3/qhit && ( 
      rem set yt_fstr_local|tocolor_find "\([0-9][0-9][0-9][0-9]\/[0-9][0-9]\/[0-9][0-9]\)"
      rem |tocolor_find "\(http\)"
      if not defined maybe_already_banner echo                  ----------------MAYBE YOU ALREADY DOWNLOAD-----------------:|colorit lightblue& set maybe_already_banner=1
      set yt_fstr_local
      set yt_f_colored_once=1
      set /a qhit-=1
    ) || set yt_fstr_local
          
          
    set /a findcc-=1
          
  )

  if not defined maybe_already_banner echo                  ----------------MAYBE YOU ALREADY DOWNLOAD-----------------:
  echo                  ------------------------------------------------------------
:find2_find_end


  >nul 2>nul set /a 3/hit&&(set ret=1&set /a yt_find2_hit=hit&  goto :yaddr_detect_alreadydown_end)
  goto :yaddr_detect_alreadydown_end
     

:yaddr_detect_alreadydown_end
  echo in :yaddr_detect_alreadydown_end
  rem >nul 2>nul set /a 3/ret||echo :YADDR_DETECT_ALREADYDOWN :FAILS
  >nul 2>nul set /a 3/ret&&(
 
    set find2_url
    echo :YADDR_DETECT_ALREADYDOWN :SUC - use 'yt/youtube r'  or  'youtube force %yturl%   '    to force download from this url: %yturl% 

  )
  set yttsprefix
  >nul 2>nul set /a 3/ret

  goto :eof

  goto :eof



:find3
:yaddr_detect_already_running
:yaddr_detect_duplicate
  echo in :yaddr_detect_duplicate
  set yttsprefix
 

  set ret=0
  set dupret=0
 



  rem 1 pass
  rem for nonyoutube url
  set "dupcheck=%yturl%"



  if defined dupcheck for /f "tokens=1* delims==" %%a in ("%dupcheck%") do set "yaddr=%%~b"&if not defined yaddr set "yaddr=%%~a"

  for %%a in (list nohead comments) do if defined %%a set yttsprefix=&goto :eof
 
 
  echo                  ----------------OR MAYBE YOU are DOWNLOADing-----------------:

  call wim yt-dlp  |findstr   /l  /c:"%yturl%"   >nul 2>nul &&(
    set dupret=1
    set dupret
    set ret=1
         
         
    echo yt-dlp ALREADY RUNNING on :"%yturl%"  on   resolution:[%resolution%]%colorcmd%
    title "DUP RUNNING on :%yturl%"
 
 
  


  )||(
    set dummy=echo echo yt-dlp ALREADY RUNNING NOT DETECT :"%yturl%"  on   resolution:[%resolution%] %colorcmd% yellow
    rem  set dupret
        
  )
 
  echo                  ----------------------------------------------------------------
    





:yaddr_detect_duplicate_end
  echo in :yaddr_detect_duplicate_end
  set yttsprefix
  >nul 2>nul set /a 3/ret

  goto :eof


 
 

:do_move_1
:domove1
 
 
     
  if not defined yt_dm_leave_size set yt_dm_leave_size=0
  
 
 
  if  /i not "%~1"==""  if not defined yt_dm_leave_cc set yt_dm_leave_cc=0
  if  /i not "%~1"=="" set /a yt_dm_enter_cc=yt_dm_leave_cc&set yt_dm_leave_cc=0

  rem set yt_dm_enter_cc 1>&2
  
  
  
  rem  set myresult_mp4=
  set myresult_srt=
  set myresult_mp4=
  set myresult_jpg=
  set myresult_maybe_part=
  set myresult_size=Sz:
  set yt_dm_del=0
  set mp4for=0
  set mp4real=0
  set srtreal=0
  set srtfor=0
  set realmove=1
  
  rem  timeout /t 10
  if not defined lean  (echo:
  echo:
  echo               in :DO_MOVE_1 %* cd=%cd%, targettempdir=%targettempdir%
 
  echo:
  )



  if not defined targettempdir echo  :do_move_1 not defined targettempdir&goto :eof
  set targetno=%targettempdir:*rand=%
  goto :do_move_1_ts_done
 


:do_move_1_ts_done
    
 
  call :do_move_1.0 %* 
 
  rem >nul 2>nul set /a 3/mp4for  && (set mp4for|colorit&set dummy=)|| 2>&1 set mp4for|colorit
 
  rem >nul 2>nul set /a 3/mp4for 

  goto :eof

 


:do_move_1.0
  %myecho%
  1>&2 echo --------------------------START- domove1.0 %* ----------------------------------------
  echo --------------------------START- domove1.0 %* ----------------------------------------
  %echo% in :do_move_1.0 %*, do_move_quota=%do_move_quota%,cd=%cd%, targettempdir=%targettempdir% 1>&2
 
  %myecho%
  set yt_dm1_called+=1
 
  set arg2=
  rem for /f "tokens=* delims= " %%a in ("%~2") do set arg2=%%a
  set arg1=%1
  set arg2=%2
 
  if not defined arg2 set arg2=neverexist
  rem echo   1 is %1
  rem echo   2 is %2
  set arg1
  set arg2
 
  %myecho%
 
       
  for %%a in  (".\%targettempdir%\*.jpg"  ".\%targettempdir%\*.webp" ".\%targettempdir%\*.png") do (
       
    if not defined myresult_jpg set myresult_jpg=%%~nxa
       
  )
  %myecho%
  if  defined yt_playlist goto  :domove___
  if not exist .\%mydate%\ md .\%mydate%\
  if exist    ".\%targettempdir%\%arg2%" 2>nul 1>&2 move /y .\%targettempdir%\*.jpg .\%mydate%\
  if exist    ".\%targettempdir%\%arg2%" 2>nul 1>&2 move /y .\%targettempdir%\*.webp .\%mydate%\
  if exist    ".\%targettempdir%\%arg2%"  2>nul 1>&2 move /y .\%targettempdir%\*.jpg.xxx .\%mydate%\
  rem if exist    ".\%targettempdir%\%arg2%"    if not exist   ".\%targettempdir%\*.f???.*"   if not exist   ".\%targettempdir%\*.mp4"     if not exist   ".\%targettempdir%\*.mkv"   if not exist   ".\%targettempdir%\*.webm"           2>nul 1>&2 move /y .\%targettempdir%\*.vtt .\
  rem move /y .\%targettempdir%\*.ccc .\
  %myecho%
:domove___
  %echo% in :domove___ %*
  %myecho%
      
  rem chcp 65001
  %myecho%
 

  for %%a in  (   ".\%targettempdir%\*.description") do (
       
    if not defined myresult_maybe_desc set myresult_maybe_desc=%%~nxa
       
  )
      
  for %%a in  (".\%targettempdir%\*.f???.mp4*"  ".\%targettempdir%\*.part*" ".\%targettempdir%\*.temp.*"   ) do (
       
    if not defined myresult_maybe_part set myresult_maybe_part=%%~nxa
       
  )
      
  %myecho%
 
:sorttemp3
  1>&2 %echo% in :sorttemp3
  %myecho%
  set dwmmp4=
  set dwmsrt=
  set clorfile=
  rem if you are not using a inner command 'dir /b /s   .\%targettempdir%\*.mkv' , instead an outer command , 
  rem may be you should do it like this  'cmd /u /c your_outer_command /b /s   .\%targettempdir%\*.mkv'^|your_outer_command2
  rem to make sure it will output chcp65001 's format. 
 
 
  rem another soft issue is ,  you have to make sure targettempdir does not contains any subdir , and more than 200 files, 
  rem  or , dir /b /s will be err , large , slow, and meaningless. !
  rem .\%targettempdir%\*.description
 
 
 
 
  set clorfile= 'dir /b /s   .\%targettempdir%\*.mkv     .\%targettempdir%\*.mp4   .\%targettempdir%\*.webm   .\%targettempdir%\*.json .\%targettempdir%\*.description  .\%targettempdir%\*.vtt  ^^^|findstr  /i /r /v  /c:"\.f[0-9][0-9][0-9]\." /c:"\.temp\."     /c:raddr.*txt$  /c:ytcmd.*txt$         '
  set clorfile2=  .\%targettempdir%\*.mkv     .\%targettempdir%\*.mp4   .\%targettempdir%\*.webm   
 
  rem  ---- no , do not use this ,because for an unfinished download , next time it will down the .description again .
  rem if not defined yt_playlist for %%a in (%clorfile2%) do if exist "%%~a"  for %%b in ( .\%targettempdir%\*.description) do if "%%~zb" equ "0" del   .\%targettempdir%\*.description
 
 
  for /f "delims="   %%a in  ( %clorfile%) do (
    if /i not "%%~xa"==".vtt"  if not defined dwmmp4 set dwmmp4=1
    rem  1>&2 echo:%targetno%,       SRT 1 or more: ".\%targettempdir%\%%~a" TO ".\"&   
    if /i   "%%~xa"==".vtt"   if not defined dwmsrt set dwmsrt=1
    set "target_a=%%~a"
    set "target_na=%%~na"
    %myecho%
    rem  set movelabel=echo
    rem 1>&2 echo

    if /i  "%%~xa"==".vtt"    set srtfor=1 
    if /i  "%%~xa"==".webm"   set /a mp4for+=1
    if /i  "%%~xa"==".mkv"    set /a mp4for+=1
    if /i  "%%~xa"==".mp4"    set /a mp4for+=1
    if /i "%%~xa"==".vtt"  call set "myresult_srt=%%myresult_srt%%%%mydelim%%%%target_na%%%%movelabelsuffix%%%%~xa"
    if defined myresult_srt call set "myresult_srt=%%myresult_srt:~-450%%"
      
      
    set mydelim=
    if defined myresult_mp4 set mydelim=;
    if defined myresult_mp4 call set "myresult_mp4=%%myresult_mp4:~-450%%"
                                      
    if /i "%%~xa"==".MP4" call set "myresult_mp4=%%myresult_mp4%%%%mydelim%%%%target_na%%%%movelabelsuffix%%%%~xa"
    if /i "%%~xa"==".mkv" call set "myresult_mp4=%%myresult_mp4%%%%mydelim%%%%target_na%%%%movelabelsuffix%%%%~xa"
    if /i "%%~xa"==".webm"  call set "myresult_mp4=%%myresult_mp4%%%%mydelim%%%%target_na%%%%movelabelsuffix%%%%~xa"
                               
    rem if defined myresult_mp4 call set "myresult_mp4=%%myresult_mp4:"=%%"
                               
    if /i  not  "%%~xa"==".vtt"    if not defined yt_playlist call tempsize %%~za&call set myresult_size=%%myresult_size%%  %%tempsize%%
    if /i  not  "%%~xa"==".vtt"    if   defined yt_playlist call set myresult_size=%%myresult_size%%  %%~za
    rem if /i not  "%%~xa"==".vtt"  if defined yt_playlist call set myresult_size=%%myresult_size%%  %%~za
      
      
    if /i not  "%%~xa"==".vtt" set /a    yt_dm_leave_cc+=1
    rem 1>&2 set yt_dm_leave_cc
      
    if /i not "%%~xa"==".vtt"   for /l %%e in (1 1 1) do  (
                   
                   
                   
                  
      if not "1"=="%%e"  rem timeout /t 3 /nobreak

                            
                                      
                           
      set movelabelsuffix=
      
                                                                      
                                                                      
      REM  do the real move for mp4 webm mkv
                                         
      if exist    ".\%targettempdir%\%arg2%"   (
        if not defined yt_playlist if defined do_move_quota set /a do_move_quota-=1
        1>&2 %echo% in CALLING MOVELABEL
                                          
        set suc=
                                                  
        for /l %%u in (1 1 5) do (
          if not defined suc echo attempt %%u:& call  %%movelabel%%  "%%target_a%%" .\%mydate%\&&(
            set /a mp4real+=1
            1>&2 echo MOVELABEL SUC :MP4
            set dummy=
            set suc=1
          )||(
            set realmove=0
            1>&2 echo MOVELABEL FAIL in %%u_st attempt  :MP4
            echo:fail on %%a|colorit yellow
            echo:fail on %%a|colorit 
            set /a fail+=1
            if not "%%u"=="5"  call timeout /t 5 nobreak
            set dummy=
          )      
                                                
                                                
        )
                                        
                                        
                                        
                                        
      )
                                        
                           
      rem set movelabelsuffix=movelabelsuffix
      rem because we want to receive movelabelsuffix from movelabel ,  so these must be put after invoking of movelabel
                              
      rem set myresult_srt 1>&2
                           
                        
    )
    rem end  if /i not "%%~xa"==".vtt" 
                    
                    
                    
                    

 

       
    if not defined yt_playlist if defined do_move_quota (
       
       
      2>nul >nul set /a 3/do_move_quota|| goto   :end_do_move_1.0
    )
  )
  rem end outermost for , 
 
 
  %myecho%
      
:end_do_move_1.0

  
 

 
 
 
  rem must update yt_dm_leave_cc with real val of this invoke of do move !
  set /a yt_dm_del=yt_dm_leave_cc-yt_dm_enter_cc
 
  rem must update yt_dm_leave_size with real val of this invoke of do move ! so :
 
  rem if not "%~1%~1"==""   for /f "tokens=3 delims= " %%a in  ('dir|findstr /i /r /c:"file.*byte"  /c:"文件.*字节"') do set yt_dm_leave_size=%%a
 
  rem in case of 'file not found'
  if not defined yt_dm_leave_size set yt_dm_leave_size=0
  set /a yt_dm_del_size=yt_dm_leave_size-yt_dm_enter_size
 
  rem set yt_dm_leave_cc 1>&2
  
  rem echo: in :end_do_move_1.0 %* 
  %myecho%
    
  rem i changed here 20240913
  if not "%~1%~1"==""    if not defined callwork (
     
    set dummy=set myresult_mp4=
     
    set dummy=set myresult_srt=
     
    set dummy=set myresult_size=
     
  )
    
    
    
  rem this is an Over Strong condition for realmove !!
    
  echo: in :end_do_move_1.1 %*  -  do the real move for vtt srt
  rem set mp4for=0
  rem if "%~1%~1"==""  for %%a in (%targettempdir%\*.part        %targettempdir%\*.part-frag*        %targettempdir%\*.f???.*        %targettempdir%\*.temp.*    ".\%targettempdir%\*.mp4" ".\%targettempdir%\*.mkv" ".\%targettempdir%\*.webm"  ".\%targettempdir%\*.vtt"    ) do set realmove=0
     
  %myecho%
  rem  echo        if exist    ".\%targettempdir%\%arg2%"    if not exist   ".\%targettempdir%\*.f???.*"   if not exist   ".\%targettempdir%\*.mp4"     if not exist   ".\%targettempdir%\*.mkv"   if not exist   ".\%targettempdir%\*.webm"    %colorcmd4% 1>&2
  REM  do the real move for vtt srt        >nul 2>nul set /a 3/mp4for&&
     
  if not exist .\%mydate% md .\%mydate%
  if exist    ".\%targettempdir%\%arg2%"    if not exist   ".\%targettempdir%\*.f???.*"   if not exist   ".\%targettempdir%\*.mp4"     if not exist   ".\%targettempdir%\*.mkv"   if not exist   ".\%targettempdir%\*.webm"          <nul call move /-y .\%targettempdir%\*.vtt .\%mydate%\   &&(
    1>&2 echo MOVE SUC :SRT
    set dummy=1
  )||(
    1>&2 echo MOVE FAIL :SRT
    set dummy=1
  )
     
  %myecho%
     
     
  echo;
  echo ++++++++++++++END++++++++domove1.0 %*   ++++++++++++++++++++++
  1>&2  echo ++++++++++++++END++++++++domove1.0 %*   ++++++++++++++++++++++
  echo;

  echo: in :end_do_move_1.2 %*  -- RADDRXXX CASE
  REM this check must be done after the moving of video and vtt files, !
  if "%~1%~1"==""  for %%a in (%targettempdir%\*.part        %targettempdir%\*.part-frag*        %targettempdir%\*.f???.*        %targettempdir%\*.temp.*    ".\%targettempdir%\*.mp4" ".\%targettempdir%\*.mkv" ".\%targettempdir%\*.webm"  ".\%targettempdir%\*.vtt"    ) do set realmove=0
     
      
  if "%~1%~1"=="" if not defined srt (
    2>nul >nul set /a 3/mp4for&&(1>&2 echo DO MOVE 1 "" mp4for RET:SUCCESS)||(1>&2 echo DO MOVE  ""  mp4for RET:FAIL)
     
    2>nul >nul set /a 3/mp4for
  )
  if "%~1%~1"=="" if defined srt (1>&2 echo DO MOVE 1  ""  srt RET:SUCCESS
  rem >nul 2>nul set /a 3/1
  2>nul >nul set /a 3/mp4for&&(1>&2 echo DO MOVE 1 "" mp4for RET:SUCCESS)||(1>&2 echo DO MOVE  ""  mp4for RET:FAIL)
     
  2>nul >nul set /a 3/mp4for
  )
     
     
     
  1>&2 echo: in :end_do_move_1.2 %*   -- CALLWORKxxx CASE|colorit
  rem "callwork"
  if not "%~1%~1"==""  if defined srt (1>&2 echo DO MOVE 1srt RET:FAIL
  >nul 2>nul set /a 3/mp4for
  ) else     (   
  >nul 2>nul set /a 3/mp4for &&(1>&2 echo DO MOVE 1mp4for RET:SUCCESS)||(1>&2 echo DO MOVE 1mp4for RET:FAIL)
  >nul 2>nul set /a 3/mp4for  
    
  )  
        
        
  goto :eof
        
        
        
 
 
 
 
 
  





 


































:ta
:tasay



  start autooff /A /M 7 /T2 0 0 0 0 /O "%~1"

  goto :eof




 




:if %1 %2 %3 %4 %5
  rem %echo% in :if %*%colorcmd% blue

  set ret=0
  if %* set ret=1

  set /a 3/ret 2>nul 1>nul
  goto :eof



:cdtt
  rem %echo% in :cdtt %*

  set ret=0
  for %%d in ("%~1") do if exist "%~1" ( 

    rem echo %%~dd and cd "%%~dpnxd"
    %%~dd&cd "%%~dpnxd"&&set ret=1

  )
  >nul 2>nul set /a 3/ret
  goto :eof
  goto :eof






  call echo "%%as456%%w3544"       is eval like this:
  0, call echo "%%as456%%w3544"   eval into
  1. call echo "%as456%w3544"    rewrite into
  2.  echo "%as456%w3544"    eval into
  3.  echo "w3544"    rewrite into 
  4.《output》 "w3544"
         

  call command/echo "%%as456%%w3544"|pipe2thiscommand       is eval like this:
  0, call command/echo "%%as456%%w3544"   eval into
  1. call command/echo "%as456%w3544"    rewrite into
  2.  command/echo "%as456%w3544"   
  if defined  as456 , i.e. if as456's val is not empty string   , as456 is substitued for its val, 
  if not defined as456 , leave %as456% as it is.  
          
  3.  
  4.
         
:randdir_delete_rule
  rem   call :randdir_delete_rule ".\youtubetemp\%targettempdir%"
  echo  in :randdir_delete_rule   , cd=%cd%, targettempdir=%targettempdir% 
  if "%~1%~1"=="" goto :eof
  if not exist "%~1\" goto :eof
  if   exist "%~1\raddr.txt" if   exist "%~1\done.raddr.txt" (
    echo  :randdir_delete_rule  exist "%~1\raddr.txt"    "done.raddr.txt" AT THE SAME TIME|colorit yellow
    goto :eof
  )



  rem dir /b %1|findstr /i /l /v /c:raddr  --- if this SUC , it means there are other files besides the 'raddr.txt' files,  
  dir /b %1|findstr /i /l /v /c:raddr||(


    del /q  "%~1\done.raddr.txt"   
    rd    /q "%~1" 2>nul 1>nul&&(echo   in :randdir_delete_rule SUC:rd   /q "%~1"  )||echo  in :randdir_delete_rule   FAIL  rd   /q "%~1"  
  )




  goto :eof


:randdir_delete_rule2
  rem   call :randdir_delete_rule ".\youtubetemp\%targettempdir%"

  %echo% in :randdir_delete_rule   , cd=%cd%, targettempdir=%targettempdir% 

  if "%~1%~1"=="" goto :eof
  if not exist "%~1\" goto :eof

  for %%A in   ("%~1.") do    for  /f "tokens=1 delims=0987654321"    %%a in ("%%~nxA")  do if /i not  "%%a"=="rand" (
    @echo  :randdir_delete_rule1.1 must operate on randXXX dir !
    goto :eof
  )

  if   exist "%~1\raddr.txt" if   exist "%~1\done.raddr.txt" (
    echo  :randdir_delete_rule  exist "%~1\raddr.txt"    "done.raddr.txt" AT THE SAME TIME|colorit yellow
    goto :eof
  )
  del /q  "%~1\done.raddr.txt"   
  rd    /q "%~1" 2>nul 1>nul&&(echo  SUC:rd   /q "%~1"  )||echo FAIL  rd   /q "%~1"  
  goto :eof

 





:movelabel_unify
:movelable_unify

  %echo% in  :movelabel_unify %*

  rem purpose:  , make sure  this :move_with_relable does not overwrite anything exist , 
  rem   max support 119 slot :  2 - 120  ,

  rem    move    ".\temp_youtube\rand%%a\*.*" .\ 
  set moved_s_t=0



  rem let 's only consider the case that "%~3"   "%~4" does not exist , and %~1 may contain wildcards *



  for %%s in  ("%~1"   "%~3"   "%~4"    )   do  (
    set foundemptyfor_s_t=1
   
    for %%t in    ("%~2\%%~nx1" )  do   if  exist   "%%t"   set foundemptyfor_s_t=0
     
  )
  >nul 2>nul set /a 3/foundemptyfor_s_t&&(    move "%%s"   "%%t" &&set moved_s_t=1)






  for  /L %%n in  (2 1 120)  do  >nul 2>nul set /a 3/moved_s_t||(

    set foundemptyfor_s_t=1
      
      
    for %%s in  ("%~1" "%~3"   "%~4" )   do    for %%t in    ("%~2\%%~nxs" )  do    (

      if exist  "%%~dpnt__%%n.%%~xt"  set foundemptyfor_s_t=0
    )
      
      
    >nul 2>nul set /a 3/foundemptyfor_s_t&&(
      move  "%%s"   "%%~dpnt__%%n.%%~xt"    &&(echo MOVED:move  "%%s" "%%~dpnt__%%n.%%~xt"&set moved_s_t=1     )
    )
      
      
  )






  goto :eof







:rf
:resumefind  %*
  %echo% in :resumefind  %*
       
  call :rf1 %* >%~sdpn0_rf1temp.txt
  type %~sdpn0_rf1temp.txt|sort
  goto :eof



:rf1
  for /l %%a in  (1000 1 1700) do set seen=0& for %%f in  ( ".\temp_youtube\rand%%a\*%~1*.*")  do (

    >nul 2>nul set /a 3/seen||if /i not "%%~xf"==".txt" (echo:%%~tf     ;%%a     ;%%f
    set seen=1
  )
  )
  goto :eof


:R
:resume  %*
  set exit=
  echo  IN :RESUME  %*
 
  if not defined YT_resume_from set YT_resume_from=raddr.txt

  rem call :cdtt .temp

  echo Continue download : 
  if  "%~1"=="" (call ytuu&goto :eof)  





  if exist "%~1\" set "_url=%~1"
  if exist "%~1\" if defined _url set "_url=%_url:*rand=%"

  set  ntest=
  set /a ntest=%~1

  rem this also support the case that %~1 is empty  ,
  if /i "%ntest%"=="%~1"    set "_url=%*"



  rem   for  %%a in ( %_url%)   do    for /d %%A in   (.\youtubetemp\\temp_youtube\rand*)  do for %%b in    ("%%A\%YT_resume_from%")  do 


  rem  same with the case of randdir_delete_rule ,     ,for /l %%a in ( 1000 1 1700) do if exist ".\youtubetemp\temp_youtube\rand%%a"   is fast enough

  set temp_youtube=__my_dlp
  for  %%a in ( %_url%)   do    for /l %%c in (580 1 586) do if  "%%a"=="%%c"   md .\youtubetemp\%temp_youtube%\rand%%a&  echo:forcem1>".\youtubetemp\%temp_youtube%\rand%%a\%YT_resume_from%"



  for  %%a in ( %_url%)   do  (
    set dummy=
    rem for /l %%c in (580 1 586) do if  "%%a"=="%%c" set targettempdir=%temp_youtube%\rand%%a\&set targettempdir|colorit yellow
  
  )&if exist ".\youtubetemp\%temp_youtube%\rand%%a\%YT_resume_from%"    (
                      
                   
                      
    for  %%b in (".\youtubetemp\%temp_youtube%\rand%%a\%YT_resume_from%") do (


      set block=0
                        
      rem for %%f in (three four five first firstdd) do set %%f=
      set firstdd=
      for /f "tokens=1,2,* delims=" %%c in (%%~sb) do  if not defined firstdd set firstdd=%%c
                        
                        
    )
    if defined firstdd set firstdd|colorit green
    rem if defined firstdd call set "firstdd=%%firstdd:*http=http%%"
    echo;
    echo;
    echo %%a:
        
    rem call findstr /c:"%%first%%"   "%~dpn0_history_log.txt"
                     
    set block=0
    for %%c in (".\youtubetemp\%temp_youtube%\rand%%a\*.part*" ".\youtubetemp\%temp_youtube%\rand%%a\*.ytdl*") do >nul 2>nul set /a 3/block||echo %%c& set block=1
                     
                     
                     
             
    rem set yt=&set yt2=
    title YOUTUBE.CMD in :resume from command line:  %*
    if not "%~1"=="" if defined firstdd (
      rem call set firstdd=%%firstdd%%
      call echo call start /d .\ %~n0 force "%%firstdd%%"
      call start /d .\ %~n0 force "%%firstdd%%"
      rem call timeout /t 12 /nobreak
      set exit=1
    ) else 2>&1 set firstdd|colorit
             
             
             
             
             
             
  )  else (
    rem else for ' for  %%a in ( %_url%)   do   if exist '


    echo not found: "%cd%\youtubetemp\%temp_youtube%\rand%%a\%YT_resume_from%"
    echo;should set current dir to the parent of parent dir of "youtubetemp\%temp_youtube%"

  )
                
                
              
  rem end if else  ' for  %%a in ( %_url%)   do   if exist '
  set YT_resume_from=
  if defined exit call timeout /t 12 /nobreak&exit
  goto :eof


:resume_raw  %*
:resume1  %*


  echo:   in resume__RAW:

  if  "%~1"=="" for /l %%a in ( 1000 1 1700) do if exist ".\temp_youtube\rand%%a\raddr.txt"  if not exist ".\temp_youtube\rand%%a\*.mp4*" (
    echo:
    echo %%a:
    type ".\temp_youtube\rand%%a\raddr.txt"
  
    set block__=0
    for /f  " delims=" %%b in   (.\temp_youtube\rand%%a\raddr.txt)  do    if not exist ".\temp_youtube\rand%%a\raddr.title.txt"  (  
  
      >nul 2>nul set /a 3/block__||(
        echo %%b|fi youtube&&call yt-dlp --flat-playlist   --skip-download --print "%%%%(original_url)s;;;%%%%(uploader)s --- %%%%(title)s" --  "%%b"
          
        set block__=1
      )
  
    )  else type  ".\temp_youtube\rand%%a\raddr.title.txt"
  
  
  ) 
  
  goto :eof

















































:findstr

  rem      %echo% in :YTfindstr %*

  set hit=0
  if "%~2"==""  echo params 2 is empty&goto :findstr_end
  if "%~1"==""  echo params 1 is empty&goto :findstr_end
  if not defined %1 echo %1 has empty val &goto :findstr_end

  call set "input=%%%1%%"
  rem set input
  REM assert there is no double quote in this input , 

  for %%a in ( %*               )  do     (
    rem  echo a_findstr is %%y
    call set "comp1=%%input:*%%~a=this%%"
    call set "comp2=%%input:*%%~a=that%%"
    rem set comp
    rem  call echo call :if "%%zcomp1%%" neq "%%zcomp2%%"%colorcmd% blue
    call :if "%%comp1%%" neq "%%comp2%%" &&(set hit=1&goto :findstr_end)
  )


:findstr_end
  rem  >nul 2>nul set /a 3/hit&&echo Findstr1 %* - SUCCESS
  rem >nul 2>nul set /a 3/hit||echo Findstr1 %* - FAIL
  rem DEBUG_jcx %echo% in :YTfindstr %*  , result hit is %hit%%colorcmd% yellow
  >nul 2>nul set /a 3/hit
  goto :eof








:findstr1

  rem      %echo% in :YTfindstr %*
  rem for %%a in (1) do for %%b in (1) do for %%c in (1) do for %%x in (1) do (
  set hit=0
  if "%~2"==""  echo params 2 is empty&goto :findstr_end
  if "%~1"==""  echo params 1 is empty&goto :findstr_end
  if not defined %1 echo %1 has empty val &goto :findstr_end

  call set "input=%%%1%%"
  rem set input
  REM assert there is no double quote in this input , 

  for %%y in ( %*               )  do     (
    rem  echo a_findstr is %%y
    call set "zcomp1=%%input:*%%~y=this%%"
    call set "zcomp2=%%input:*%%~y=that%%"
    rem set comp
    rem  call echo call :if "%%zcomp1%%" neq "%%zcomp2%%"%colorcmd% blue
    call :if "%%zcomp1%%" neq "%%zcomp2%%" &&(set hit=1&goto :findstr_end1)
  )
  rem )

:findstr_end1
  rem  >nul 2>nul set /a 3/hit&&echo Findstr1 %* - SUCCESS
  rem >nul 2>nul set /a 3/hit||echo Findstr1 %* - FAIL

  >nul 2>nul set /a 3/hit
  goto :eof








:touchforce
  echo: 2>"%~1"
:touch
  if not exist "%~1" echo: 2>"%~1"

  goto :eof
:manglename
  set manglename=
  set mangledpnx=
  set input=%*
  rem if not exist "%input%" set manglename=&goto :eof
  if defined input set "input=%input:"=%"
  if defined input set "input=%input:<=_%"
  if defined input set "input=%input:>=_%"
  if defined input set "input=%input:|=_%"
  if defined input set "input=%input:&=_%"
  if defined input set "input=%input::=_%"
  rem if defined input set "input=%input: =_%"
  if defined input set "input=%input:\=_%"
  if defined input set "input=%input:/=_%"
  if defined input set "input=%input:+=_%"
  rem if defined input set "input=%input:-=_%"
  if defined input set "input=%input:?=_%"
  if defined input set "input=%input:(=_%"
  if defined input set "input=%input:)=_%"







  if defined input set "manglename=%input: =_%"
  rem set manglename
  if defined input set "mangledpnx=%input%"


  goto :eof


:finddelay
  rem hit_predict   , means : the least amount of  chance of keywords that we are testing , 

  rem hit_p_sign==0  , means : premangle contains for some keywords in the keywords list for at least hit_predict chance , 
  rem hit_p_sign==1  , means : premangle NOT contains for some keywords in the keywords list for at least hit_predict chance , 
  rem    echo in :finddelay %*
  if not defined hit_predict set hit_predict=1
  set hit_p_sign=
  set  hit_p_sign_positivelogic=
  set hit=0
  set fcmd_tempout1=

  set hit_position_vec=


  if "%~2"==""  echo params 2 is empty&goto :finddelay_end
  if "%~1"==""  echo params 1 is empty&goto :finddelay_end
  if not defined %1 echo %1 has empty val &goto :finddelay_end


  setlocal enabledelayedexpansion
  set input=!%1!

     
  REM assert there is no double quote in this input , 

  rem   for %%a in ( %1  %2               )  do     (

  set cc=0
  for %%a in ( %*               )  do     (
    set /a cc+=1
    set comp1=!input:*%%~a=this!
    set comp2=!input:*%%~a=that!



    if "!comp1!" neq "!comp2!" (
      set hit_position_vec=!hit_position_vec! !cc!
      
      rem  call set "fcmd_tempout1=%%input:*%~3=%~4%%"
      set /a hit+=1
    )
  )


:finddelay_end
  endlocal&set hit=%hit%&set hit_position_vec=%hit_position_vec%
  rem  >nul 2>nul set /a 3/hit&&echo finddelay1 %* - SUCCESS
  rem >nul 2>nul set /a 3/hit||echo finddelay1 %* - FAIL
  rem echo hit=%hit%
  if not defined hit_predict set hit_predict=0
  set /a hit_predict=hit-hit_predict
  rem grab  hit_predict 's sign
  >nul 2>nul set /a 3/hit_predict||set hit_p_sign=0
  >nul 2>nul set /a 3/hit_predict&&(
    set /a hit_p_s=hit_predict-1
    set /a hit_p_sign=hit_p_s/hit_predict

  )
  rem set /a hit_p_sign=1-hit_p_sign


  rem set hit_p_sign

  rem ASSERT hit_p_sign  is now defined , 
  if not defined hit_p_sign echo ASSERT fails: hit_p_sign should be defined , 

  >nul 2>nul set /a 3/hit_p_sign&&(set /a hit_p_sign_positivelogic=0)
  >nul 2>nul set /a 3/hit_p_sign||(set /a hit_p_sign_positivelogic=1)
  rem set hit_p_sign_positivelogic
  rem  set hit_position_vec
  rem hit_p_sign==0  , means : premangle contains for some keywords in the keywords list for at least hit_predict chance , 
  rem hit_p_sign==1  , means : premangle NOT contains for some keywords in the keywords list for at least hit_predict chance , 

  >nul 2>nul set /a 3/hit
  goto :eof



                   
                   
  i wonder this                :if_defined_space  will process percent symbol in filenames  right , 
  if this matters , suggest using findstr /v /g   instead , 
                   
                   
                   
                   
:if_defined_space

  REM usage : call :if_defined_space  "def[this is a book]"&&echo "def[this is a book]" is defined !





  set if_defined_space=0


  call set "testdef=%%%~1%%"
  if defined testdef set if_defined_space=1



  >nul 2>nul set /a 3/if_defined_space&&echo %~1 is defined !
  >nul 2>nul set /a 3/if_defined_space||echo %~1 is NOT defined !
  >nul 2>nul set /a 3/if_defined_space

  goto :eof

















:c
:cc
:chrome
  %echo% in :chrome %*  ".\youtubetemp\%temp_youtube%\rand%2\*raddr.txt"
  echo type  ".\youtubetemp\%temp_youtube%\rand%2\*raddr.txt"
  type  ".\youtubetemp\%temp_youtube%\rand%2\*raddr.txt"
  for %%a in ( ".\youtubetemp\%temp_youtube%\rand%2\*raddr.txt" )   do  for /f  "delims="   %%b in (%%~sa)  do (
    echo start  C:\Users\%win_username%\AppData\Local\Google\Chrome\Application\chrome.exe %%b
    start  C:\Users\%win_username%\AppData\Local\Google\Chrome\Application\chrome.exe %%b
    goto :eof
  )
          
  goto :eof








:yturl_rfc
  set result=
  for /f     "tokens=1-25*      delims=~=*"    %a in ("234234fwfagfasdfasdf~*=asdgasdfas") do set result=%a%b%c%d%e%f
  if not defined result goto :eof

  set "result=%result:"=%"
  set "result=%result:?=,%"
  set ylist=
  set yv=
  set yact=-1
  for %%a in (%result% ) do (
    set tokcurr=%%a
    >nul 2>nul set /a 3/yact||(call set y%%toklast%%=%%tokcurr%%)
 


    if /i "%%a"=="v" set yact=1
    if /i "%%a"=="list" set yact=1
    set toklast=%%a


    set /a yact-=1



  )

  set yaddr=%yv%
  if defined ylist set yaddr=https://www.youtube.com/playlist?list=%ylist%


  goto :eof




:playliststart2_strict
  in start of youtube.cmd , do nothing , 



  make a  ytt_interval3.cmd
  and later in :AAAAAA
  because yt-dlp will mark downloaded file with  'archive' attribute :
     
  use the same logic in ytt_interval2.cmd to ONLY process these : 
  for  /f "delims="  %%a in (' dir /aa /b /s %targettempdir%\*.mkv    %targettempdir%\*.mp4   %targettempdir%\*.webm    |findstr  /i /r /v  /c:"\.f[0-9][0-9][0-9]\."' ) do (
          
    rem make append and attrib -a  in a  'critical section ' logic ,   --- this fix for :playliststart2_nostrict   's no strict rule , 
    echo: %%a |prefix with %date% %time% playlist_id  >>log2.txt
    rem if you loss power here , %targettempdir%\*%%a*.mp4 'a attribute will not be changed , it will be duplicate  >>log2.txt next time , at least no loss. 
    call attrib -a "%targettempdir%\%%a"
  )
  
  

  
  and do the same for .vtt  into log2_Srt.txt



  goto :eof

:playliststart2.1
  or , 
  for %%a in (%ytid_vec%) do 2>nul >nul call  findstr  /l /v  /c:"%%~a" log2.txt||  (
  
    rem make append and attrib -a  in a  'critical section ' logic ,   --- this fix for :playliststart2_nostrict   's no strict rule , 
    dir %targettempdir%\*%%a*.mp4   %targettempdir%\*%%a*.mkv  %targettempdir%\*%%a*.webm |prefix with playlist_id  >>log2.txt
    call attrib -a %targettempdir%\*%%a*.mp4   %targettempdir%\*%%a*.mkv  %targettempdir%\*%%a*.webm
  
  )
  goto :eof




:playliststart2.0







  rem set clorfile_mp4= 'dir /b /s  /aa  .\*.mkv     .\*.mp4   .\*.webm   .\*.vtt  ^|findstr  /i /r /v  /c:"\.f[0-9][0-9][0-9]\."'
  rem set clorfile_srt= 'dir /b /s  /aa .\*.vtt  ^|findstr  /i /r /v  /c:"\.f[0-9][0-9][0-9]\."'
  rem normal yt-dlp downfiles has a archive attribute , 
  so in here we can: 
  call attrib -a %targettempdir%\*.*
  call attrib +a %targettempdir%\*.f???.* %targettempdir%\*.part




  and later in :AAAAAA
  %clorfile_mp4% >>log2.txt
  %clorfile_srt% >>log2_Srt.txt


  goto :eof


:playliststart
:playliststart1
 
  set cc=0
  set ff=0

  for %%a in (%targettempdir%\*[%resolution%]*.mkv   %targettempdir%\*[%resolution%]*.webm   %targettempdir%\*[%resolution%]*.mp4) do (
  
    set test=
    for %%b in ("%%~na") do for   /f " tokens=1 delims=0123456789"  %%c in ("%%~xb") do (set test=1& if /i not  "%%~c"==".f" (set /a cc+=1) else set /a ff+=1)
    if not defined test set /a cc+=1
  
  )
  
  
  set cc
  set ff
  
  set /a cc+=1
  

  
  
:playliststart1_yturladd
  set yturladd= --playlist-start %cc%    %yturladd% 


 

  goto :eof




:yt_cprefix
  echo in :yt_cprefix ,   cd=%cd%
  1>&2 echo in :yt_cprefix,   cd=%cd%
  set yt_cprefix=
 
  if defined myresult_jpg set "yt_cprefix=%yt_cprefix% Jpg"
  if defined myresult_jpg set "yt_cfail=%myresult_jpg%"
  if defined myresult_srt set "yt_cprefix=%yt_cprefix% Srt"
  if defined myresult_srt set "yt_cfail=%myresult_srt%"
  if defined myresult_maybe_desc set "yt_cprefix=%yt_cprefix% Desc"
  if defined myresult_maybe_desc set "yt_cfail=%myresult_maybe_desc%"
  if defined myresult_maybe_part set "yt_cprefix=%yt_cprefix% Part"
  if defined myresult_maybe_part set "yt_cfail=%myresult_maybe_part%"
  if defined myresult_mp4 set "yt_cprefix=MP4 %yt_cprefix% "
  if defined myresult_mp4 set "yt_cfail=%myresult_mp4%"
  if not defined yt_cprefix set yt_cprefix=[none]
  set yt_cprefix
  goto :eof
:yt_title_cfail
  echo in :yt_title_cfail %* cd=%cd%
  call :yt_cprefix
 
  rem   we already called :yt_cprefix , so no need to    if defined myresult_mp4 set "yt_cfail=%myresult_mp4%"
  if not defined 3rdsite if not defined yt_cfail if /i  "%yturl%"=="aabbccddee"  set yt_cfail=YT_CFAIL PHONY XXYYZZAA FOR THIS RESULT
 
 
  rem set "yt_cfail= %yt_cfail% %yturl%"
  if defined yt_playlist title PLAYLIST yt_cfail %yt_cprefix%  MU:%m_used%,res:%resolution%, PREPARED AT :"%targettempdir%"&goto :eof
 
 
 
  if not defined targettempdir set targettempdir=$$
 
 
 
  if not defined yt_cfail if defined yt_fstr_local title A%forcedownload%:%yt_cprefix%         mu:%m_used%,res:%resolution%,T:%targettempdir:~-9%,  %yt_fstr_local:~0,13%  %yt_fstr_local:~92,75%  ... %yt_fstr_local:~-35%  
 
  if not defined yt_cfail if not defined yt_fstr_local title E%forcedownload%:%yt_cprefix%         mu:%m_used%,res:%resolution%,T:%targettempdir:~-9%, "%yturl:~0,35% ... %yturl:~-35%  "
  if   defined yt_cfail title C%forcedownload%:%yt_cprefix%         mu:%m_used%,res:%resolution%,T:%targettempdir:~-9%, "%yt_cfail:~0,35% ... %yt_cfail:~-35%  "
 
  if "%targettempdir%"=="$$" set targettempdir=

  goto :eof






:eof1
  echo in :eof1  ret=%ret%
  rem 'goto :eof' and even 'REM ' will return set /a 3/1 !!! however , one or more carriage return is allowed in the end , 
  call :yt_title_cfail
 
  rem only the TARGETTEMPDIR is critical to be manually taken care of. :
 
  set targettempdir_last=%targettempdir%
  rem set targettempdir=
 
 
 
  rem echo    A/C/f - alreadydownload found/alreadydownload not found/forcedown is on
  rem echo    none/srt /pdesc/MP4 - file type found in the downloaded files  :  none/srt/.description or mp4.temp.part/MP4 
  rem echo:
  set r=
  if not defined srt if defined yt_fstr_local if not defined myresult_mp4 set r=1
  if  defined srt if not defined myresult_srt set r=1
 
  rem >nul 2>nul set /a 3/ret
  rem set url_lastused|1>&2 sed -e "s/--/\n--/g" 
  set yt_fstr_local
  set myresult_size
  if defined myresult_mp4 2>nul >nul (set /a 3/1) else set /a 3/0
  if defined srt 2>nul >nul (set /a 3/1)  
 
  goto :eof
 
 
 
 
 
 
 
 
 
 
  [download] Got error: HTTP Error 403: Forbidden. Retrying fragment 1 (10/10)...
  [download] fragment not found; Skipping fragment 1 ...
  [download] Got error: HTTP Error 403: Forbidden. Retrying fragment 2 (1/10)...
 

 