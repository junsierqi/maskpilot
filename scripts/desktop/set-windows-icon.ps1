param(
  [Parameter(Mandatory = $true)][string]$Executable,
  [Parameter(Mandatory = $true)][string]$Icon
)
$ErrorActionPreference = "Stop"
. (Join-Path $PSScriptRoot '../artifacts/engineering-output.ps1')
$Executable = Get-EngineeringOutputPath $Executable
$previousTemporaryEnvironment = Set-EngineeringTemporaryEnvironment
try {

# Called only on the unpublished Desktop staging executable, never the installed runtime.
Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Collections.Generic;
using System.ComponentModel;
using System.Runtime.InteropServices;

public static class MaskPilotApplicationIcon {
  delegate bool NameCallback(IntPtr module, IntPtr type, IntPtr name, IntPtr parameter);
  delegate bool LanguageCallback(IntPtr module, IntPtr type, IntPtr name, ushort language, IntPtr parameter);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr LoadLibraryEx(string file, IntPtr reserved, uint flags);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool FreeLibrary(IntPtr module);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool EnumResourceNames(IntPtr module, IntPtr type, NameCallback callback, IntPtr parameter);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool EnumResourceLanguages(IntPtr module, IntPtr type, IntPtr name, LanguageCallback callback, IntPtr parameter);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr BeginUpdateResource(string file, bool deleteExisting);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool UpdateResource(IntPtr update, IntPtr type, IntPtr name, ushort language, byte[] data, uint size);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool EndUpdateResource(IntPtr update, bool discard);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern IntPtr FindResourceEx(IntPtr module, IntPtr type, IntPtr name, ushort language);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr LoadResource(IntPtr module, IntPtr resource);
  [DllImport("kernel32.dll", SetLastError=true)] static extern uint SizeofResource(IntPtr module, IntPtr resource);
  [DllImport("kernel32.dll", SetLastError=true)] static extern IntPtr LockResource(IntPtr data);

  static Exception Error() { return new Win32Exception(Marshal.GetLastWin32Error()); }
  static List<int> Names(IntPtr module, int type) {
    var ids = new List<int>();
    bool numeric = true;
    NameCallback callback = delegate(IntPtr m, IntPtr t, IntPtr n, IntPtr p) {
      long id = n.ToInt64();
      if(id <= 0 || id > ushort.MaxValue) { numeric = false; return false; }
      ids.Add((int)id); return true;
    };
    bool enumerated = EnumResourceNames(module, new IntPtr(type), callback, IntPtr.Zero);
    if(!numeric) throw new InvalidDataException("Only numeric icon resources are supported.");
    if(!enumerated) throw Error();
    return ids;
  }
  static List<ushort> Languages(IntPtr module, int id) {
    var result = new List<ushort>();
    LanguageCallback callback = delegate(IntPtr m, IntPtr t, IntPtr n, ushort language, IntPtr p) { result.Add(language); return true; };
    if(!EnumResourceLanguages(module, new IntPtr(14), new IntPtr(id), callback, IntPtr.Zero) || result.Count == 0) throw Error();
    return result;
  }
  static byte[] Resource(IntPtr module, int type, int id, ushort language) {
    IntPtr resource = FindResourceEx(module, new IntPtr(type), new IntPtr(id), language);
    if(resource == IntPtr.Zero) throw Error();
    uint size = SizeofResource(module, resource);
    IntPtr data = LockResource(LoadResource(module, resource));
    if(data == IntPtr.Zero || size == 0 || size > 8 * 1024 * 1024) throw new InvalidDataException("Invalid icon resource.");
    var bytes = new byte[size]; Marshal.Copy(data, bytes, 0, bytes.Length); return bytes;
  }
  static void Equal(byte[] a, byte[] b) {
    if(a.Length != b.Length) throw new InvalidDataException("Embedded icon size differs.");
    for(int i=0;i<a.Length;i++) if(a[i]!=b[i]) throw new InvalidDataException("Embedded icon bytes differ.");
  }
  public static void Set(string executable, string icon) {
    byte[] bytes = File.ReadAllBytes(icon);
    if(bytes.Length < 22 || bytes.Length > 8*1024*1024 || BitConverter.ToUInt16(bytes,0)!=0 || BitConverter.ToUInt16(bytes,2)!=1) throw new InvalidDataException("Invalid ICO header.");
    int count = BitConverter.ToUInt16(bytes,4);
    if(count < 1 || count > 32 || 6 + count*16 > bytes.Length) throw new InvalidDataException("Invalid ICO count.");
    var images = new List<byte[]>();
    for(int i=0;i<count;i++) {
      int start=6+i*16;
      uint size=BitConverter.ToUInt32(bytes,start+8), offset=BitConverter.ToUInt32(bytes,start+12);
      if(size == 0 || offset < 6+count*16 || (ulong)offset+size > (ulong)bytes.Length) throw new InvalidDataException("Invalid ICO image bounds.");
      var image=new byte[size]; Buffer.BlockCopy(bytes,(int)offset,image,0,(int)size); images.Add(image);
    }
    IntPtr module=LoadLibraryEx(executable,IntPtr.Zero,0x22);
    if(module==IntPtr.Zero) throw Error();
    int group,first; List<ushort> languages;
    try {
      var groups=Names(module,14); if(groups.Count!=1) throw new InvalidDataException("Desktop executable must contain exactly one application icon group.");
      group=groups[0]; languages=Languages(module,group);
      var ids=Names(module,3); first=1; foreach(int id in ids) first=Math.Max(first,id+1);
      if(first+count > ushort.MaxValue) throw new InvalidDataException("Icon resource IDs exhausted.");
    } finally { FreeLibrary(module); }
    byte[] groupBytes;
    using(var stream=new MemoryStream()) using(var writer=new BinaryWriter(stream)) {
      writer.Write((ushort)0);writer.Write((ushort)1);writer.Write((ushort)count);
      for(int i=0;i<count;i++) { writer.Write(bytes,6+i*16,12);writer.Write((ushort)(first+i)); }
      groupBytes=stream.ToArray();
    }
    IntPtr update=BeginUpdateResource(executable,false);
    if(update==IntPtr.Zero) throw Error();
    bool completed=false;
    try {
      foreach(ushort language in languages) {
        for(int i=0;i<count;i++) if(!UpdateResource(update,new IntPtr(3),new IntPtr(first+i),language,images[i],(uint)images[i].Length)) throw Error();
        if(!UpdateResource(update,new IntPtr(14),new IntPtr(group),language,groupBytes,(uint)groupBytes.Length)) throw Error();
      }
      IntPtr pending=update; update=IntPtr.Zero;
      if(!EndUpdateResource(pending,false)) throw Error();
      completed=true;
    } finally { if(update!=IntPtr.Zero) EndUpdateResource(update,true); }
    if(!completed) throw new InvalidDataException("Icon update was not committed.");
    module=LoadLibraryEx(executable,IntPtr.Zero,0x22);
    if(module==IntPtr.Zero) throw Error();
    try {
      foreach(ushort language in languages) {
        Equal(Resource(module,14,group,language),groupBytes);
        for(int i=0;i<count;i++) Equal(Resource(module,3,first+i,language),images[i]);
      }
    } finally { FreeLibrary(module); }
  }
}
'@
[MaskPilotApplicationIcon]::Set([IO.Path]::GetFullPath($Executable), [IO.Path]::GetFullPath($Icon))
Write-Output "MASKPILOT_WINDOWS_ICON_READY"
} finally { Restore-EngineeringTemporaryEnvironment $previousTemporaryEnvironment }
