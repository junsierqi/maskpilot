using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.Management;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using Microsoft.Win32.SafeHandles;

public static class PauseOwnedNetwork {
  [DllImport("kernel32.dll",SetLastError=true)] static extern SafeFileHandle OpenProcess(uint access,bool inherit,int pid);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetExitCodeProcess(SafeFileHandle process,out uint code);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern bool QueryFullProcessImageNameW(SafeFileHandle process,uint flags,StringBuilder image,ref uint size);
  [DllImport("kernel32.dll",SetLastError=true)] static extern SafeFileHandle OpenThread(uint access,bool inherit,int id);
  [DllImport("kernel32.dll",SetLastError=true)] static extern uint SuspendThread(SafeFileHandle thread);
  [DllImport("kernel32.dll",SetLastError=true)] static extern uint ResumeThread(SafeFileHandle thread);
  [DllImport("kernel32.dll",SetLastError=true)] static extern bool GetExitCodeThread(SafeFileHandle thread,out uint code);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern SafeFileHandle CreateFileW(string path,uint access,uint share,IntPtr security,uint creation,uint flags,IntPtr template);
  [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern uint GetFinalPathNameByHandleW(SafeFileHandle file,StringBuilder path,uint size,uint flags);
  [DllImport("shell32.dll",CharSet=CharSet.Unicode,SetLastError=true)] static extern IntPtr CommandLineToArgvW(string command,out int count);
  [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr memory);
  static bool Alive(SafeFileHandle process) {uint code;if(!GetExitCodeProcess(process,out code))throw new System.ComponentModel.Win32Exception();return code==259;}
  static string Image(SafeFileHandle process) {var text=new StringBuilder(32768);uint size=(uint)text.Capacity;if(!QueryFullProcessImageNameW(process,0,text,ref size))throw new System.ComponentModel.Win32Exception();return Path.GetFullPath(text.ToString());}
  static string DirectoryIdentity(string path) {
    using(var handle=CreateFileW(path,0,7,IntPtr.Zero,3,0x02000000u,IntPtr.Zero)) {
      if(handle.IsInvalid)throw new InvalidOperationException();
      var text=new StringBuilder(32768);uint size=GetFinalPathNameByHandleW(handle,text,(uint)text.Capacity,0);
      if(size==0||size>=text.Capacity)throw new InvalidOperationException();return text.ToString().TrimEnd('\\');
    }
  }
  static string[] Arguments(string command) {
    int count;IntPtr memory=CommandLineToArgvW(command,out count);if(memory==IntPtr.Zero)throw new InvalidOperationException();
    try {var result=new string[count];for(int i=0;i<count;i++)result[i]=Marshal.PtrToStringUni(Marshal.ReadIntPtr(memory,i*IntPtr.Size));return result;}
    finally {LocalFree(memory);}
  }
  static string Switch(string[] args,string name) {
    string value=null,prefix="--"+name+"=";int count=0;
    foreach(string item in args)if(item.StartsWith(prefix,StringComparison.OrdinalIgnoreCase)){value=item.Substring(prefix.Length);count++;}
    if(count>1)throw new InvalidOperationException();return value;
  }
  static string Command(int pid,out int parent) {
    string command=null;parent=0;
    using(var search=new ManagementObjectSearcher("SELECT CommandLine,ParentProcessId FROM Win32_Process WHERE ProcessId="+pid)) {
      search.Options.Timeout=TimeSpan.FromSeconds(5);
      using(var rows=search.Get())foreach(ManagementObject row in rows)using(row){command=row["CommandLine"] as string;parent=Convert.ToInt32(row["ParentProcessId"]);}
    }
    if(command==null)throw new InvalidOperationException();return command;
  }
  public static int Main(string[] args) {
    var handles=new List<SafeFileHandle>();var ids=new HashSet<int>();int resumed=0,exited=0;Exception failure=null;bool activated=false;string stage="arguments";
    try {
      if(args.Length!=6)throw new ArgumentException();
      int mainId=Int32.Parse(args[0]),childId=Int32.Parse(args[1]),hold=Int32.Parse(args[5]);
      if(mainId<=0||childId<=0||mainId==childId||hold<250||hold>12000)throw new ArgumentException();
      string expected=Path.GetFullPath(args[2]);
      stage="process-images";
      using(var main=OpenProcess(0x101000u,false,mainId))using(var child=OpenProcess(0x101000u,false,childId)) {
        stage="main-handle";if(main.IsInvalid)throw new System.ComponentModel.Win32Exception();
        stage="child-handle";if(child.IsInvalid)throw new System.ComponentModel.Win32Exception();
        stage="main-alive";if(!Alive(main))throw new InvalidOperationException();
        stage="child-alive";if(!Alive(child))throw new InvalidOperationException();
        stage="main-image";if(!String.Equals(Image(main),expected,StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException();
        stage="child-image";if(!String.Equals(Image(child),expected,StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException();
        stage="main-command";
        int parent;var mainArgs=Arguments(Command(mainId,out parent));
        if(Switch(mainArgs,"type")!=null||Switch(mainArgs,"maskpilot-profile-id")!=args[3])throw new InvalidOperationException();
        stage="main-directory";
        string directory=Switch(mainArgs,"user-data-dir");if(directory==null)throw new InvalidOperationException();
        string actual=DirectoryIdentity(directory),root=DirectoryIdentity(args[4]);
        if(!actual.Equals(root,StringComparison.OrdinalIgnoreCase)&&!actual.StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase))throw new InvalidOperationException();
        stage="child-command";
        var childArgs=Arguments(Command(childId,out parent));
        if(parent!=mainId||Switch(childArgs,"type")!="utility"||Switch(childArgs,"utility-sub-type")!="network.mojom.NetworkService"||!Alive(main)||!Alive(child))throw new InvalidOperationException();
        try {
          bool stable=false;
          for(int pass=0;pass<4;pass++) {
            int before=handles.Count;
            using(var process=Process.GetProcessById(childId))foreach(ProcessThread thread in process.Threads)using(thread) {
              if(ids.Contains(thread.Id))continue;
              stage="thread-open";
              var handle=OpenThread(0x802u,false,thread.Id);
              if(handle.IsInvalid){handle.Dispose();throw new InvalidOperationException();}
              stage="thread-suspend";
              if(SuspendThread(handle)==UInt32.MaxValue){handle.Dispose();throw new System.ComponentModel.Win32Exception();}
              ids.Add(thread.Id);handles.Add(handle);
            }
            if(handles.Count==before){stable=true;break;}
          }
          stage="stable-thread-set";
          if(!stable||handles.Count==0||!Alive(main)||!Alive(child))throw new InvalidOperationException();
          activated=true;stage="paused";
          Console.WriteLine("{\"phase\":\"paused\",\"mainPid\":"+mainId+",\"childPid\":"+childId+",\"threads\":"+handles.Count+",\"holdMs\":"+hold+",\"at\":\""+DateTime.UtcNow.ToString("O")+"\"}");Console.Out.Flush();
          Thread.Sleep(hold);
        } finally {
          foreach(var handle in handles) {
            uint code;
            if(GetExitCodeThread(handle,out code)&&code!=259){exited++;continue;}
            if(ResumeThread(handle)==UInt32.MaxValue){if(failure==null)failure=new InvalidOperationException();}else resumed++;
          }
        }
      }
    } catch(Exception error){failure=error;}
    finally {foreach(var handle in handles)handle.Dispose();}
    Console.WriteLine("{\"phase\":\"released\",\"activated\":"+(activated?"true":"false")+",\"suspended\":"+handles.Count+",\"resumed\":"+resumed+",\"alreadyExited\":"+exited+",\"error\":"+(failure==null?"null":"\""+failure.GetType().Name+"\"")+",\"errorStage\":"+(failure==null?"null":"\""+stage+"\"")+",\"nativeError\":"+(failure is System.ComponentModel.Win32Exception?((System.ComponentModel.Win32Exception)failure).NativeErrorCode:0)+"}");
    return failure==null?0:1;
  }
}
