// Native Windows file leases for MaskPilot Persistence Infrastructure.
using System;
using System.IO;
using System.Text;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Security.Principal;
using System.Security.AccessControl;
using System.Collections.Generic;
using System.Runtime.Serialization;
using System.Runtime.Serialization.Json;
using Microsoft.Win32.SafeHandles;
public sealed class MaskPilotFileLease : IDisposable {
  [StructLayout(LayoutKind.Sequential)] struct Information {
    public uint Attributes, CreationLow, CreationHigh, AccessLow, AccessHigh, WriteLow, WriteHigh;
    public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
  }
  [StructLayout(LayoutKind.Sequential)] struct Disposition { public byte Delete; }
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern SafeFileHandle CreateFileW(string path, uint access, uint share, IntPtr security, uint creation, uint flags, IntPtr template);
  [DllImport("kernel32.dll", SetLastError=true)]
  static extern bool GetFileInformationByHandle(SafeFileHandle handle, out Information info);
  [DllImport("kernel32.dll", SetLastError=true)]
  static extern bool SetFileInformationByHandle(SafeFileHandle handle, int kind, ref Disposition info, uint size);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
  static extern bool MoveFileExW(string source, string destination, uint flags);
  readonly string target;
  readonly FileStream stream;
  bool disposed;
  public MaskPilotFileLease(string dataPath) {
    target = Path.GetFullPath(dataPath);
    var handle = CreateFileW(target + ".lock", 0xC0010000u, 0, IntPtr.Zero, 4, 0x00200080u, IntPtr.Zero);
    if (handle.IsInvalid) { int error = Marshal.GetLastWin32Error(); handle.Dispose(); throw new Win32Exception(error); }
    FileStream opened = null;
    try {
      Information info;
      if (!GetFileInformationByHandle(handle, out info)) throw new Win32Exception(Marshal.GetLastWin32Error());
      if ((info.Attributes & 0x410u) != 0 || info.Links != 1 || info.SizeHigh != 0 || info.SizeLow > 4096) throw new InvalidDataException();
      opened = new FileStream(handle, FileAccess.ReadWrite);
      string marker;
      using (var sha = SHA256.Create()) marker = "maskpilot.write-lock/v2:" + Convert.ToBase64String(sha.ComputeHash(Encoding.Unicode.GetBytes(target.ToUpperInvariant())));
      var existing = new byte[(int)opened.Length];
      int offset = 0;
      while (offset < existing.Length) { int n = opened.Read(existing, offset, existing.Length-offset); if (n == 0) throw new InvalidDataException(); offset += n; }
      if (existing.Length != 0 && Encoding.UTF8.GetString(existing) != marker) throw new InvalidDataException();
      // Validate the opened object before scheduling deletion; do not follow a link.
      var disposition = new Disposition { Delete = 1 };
      if (!SetFileInformationByHandle(handle, 4, ref disposition, 1)) throw new Win32Exception(Marshal.GetLastWin32Error());
      var bytes = new UTF8Encoding(false).GetBytes(marker);
      opened.Position = 0; opened.SetLength(0); opened.Write(bytes, 0, bytes.Length); opened.Flush(true);
      stream = opened;
    } catch { if (opened != null) opened.Dispose(); else handle.Dispose(); throw; }
  }
  public void Publish(string temporary) {
    if (disposed) throw new ObjectDisposedException("lease");
    temporary = Path.GetFullPath(temporary);
    string name = Path.GetFileName(temporary), prefix = Path.GetFileName(target) + ".";
    Guid unique;
    if (!String.Equals(Path.GetDirectoryName(temporary), Path.GetDirectoryName(target), StringComparison.OrdinalIgnoreCase)
        || !name.StartsWith(prefix, StringComparison.Ordinal) || !name.EndsWith(".tmp", StringComparison.Ordinal)
        || !Guid.TryParse(name.Substring(prefix.Length, name.Length-prefix.Length-4), out unique)
        || (File.GetAttributes(temporary) & (FileAttributes.ReparsePoint | FileAttributes.Directory)) != 0) throw new InvalidDataException();
    // Publication stays in the process holding the OS lock, so a lost host cannot publish later.
    if (!MoveFileExW(temporary, target, 9)) throw new Win32Exception(Marshal.GetLastWin32Error());
  }
  public void Dispose() { if (!disposed) { disposed = true; stream.Dispose(); } }
}

[DataContract]
public sealed class MaskPilotPersistenceRequest {
  [DataMember(Name="id", IsRequired=true)] public string Id;
  [DataMember(Name="operation", IsRequired=true)] public string Operation;
  [DataMember(Name="path")] public string Path;
  [DataMember(Name="lease")] public string Lease;
  [DataMember(Name="temporary")] public string Temporary;
  [DataMember(Name="value")] public string Value;
  [DataMember(Name="binding")] public string Binding;
  [DataMember(Name="purpose")] public string Purpose;
  [DataMember(Name="cache")] public string Cache;
}

public static class MaskPilotPersistenceHost {
  public static void Run() {
    var leases = new Dictionary<string, MaskPilotFileLease>();
    var serializer = new DataContractJsonSerializer(typeof(MaskPilotPersistenceRequest));
    try {
      Console.Out.WriteLine("{\"ready\":true}");
      string line;
      while ((line = Console.ReadLine()) != null) {
        string id = "";
        try {
          if (line.Length > 16 * 1024 * 1024) throw new InvalidDataException();
          MaskPilotPersistenceRequest request;
          using (var input = new MemoryStream(Encoding.UTF8.GetBytes(line))) {
            request = (MaskPilotPersistenceRequest)serializer.ReadObject(input);
          }
          Guid identifier;
          if (!Guid.TryParseExact(request.Id, "D", out identifier)) throw new InvalidDataException();
          id = request.Id;
          string field = null, value = null;
          if (request.Operation == "lock") {
            if (leases.ContainsKey(id)) throw new InvalidDataException();
            leases.Add(id, new MaskPilotFileLease(request.Path));
            field = "lease"; value = id;
          } else if (request.Operation == "publish") {
            leases[request.Lease].Publish(request.Temporary);
          } else if (request.Operation == "unlock") {
            leases[request.Lease].Dispose(); leases.Remove(request.Lease);
          } else if (request.Operation == "secure-directory") {
            if(request.Cache!=null&&request.Cache!="enabled"&&request.Cache!="disabled")throw new InvalidDataException();
            MaskPilotPrivateDirectory.Secure(request.Path,request.Purpose,request.Cache!="disabled");
          } else if (request.Operation == "protect" || request.Operation == "unprotect") {
            byte[] input = Convert.FromBase64String(request.Value), output = null;
            byte[] binding = Convert.FromBase64String(request.Binding);
            try {
              output = request.Operation == "protect"
                  ? ProtectedData.Protect(input, binding, DataProtectionScope.CurrentUser)
                  : ProtectedData.Unprotect(input, binding, DataProtectionScope.CurrentUser);
              field = "value"; value = Convert.ToBase64String(output);
            } finally {
              Array.Clear(input, 0, input.Length);
              if (output != null) Array.Clear(output, 0, output.Length);
            }
          } else throw new InvalidDataException();
          // Identifiers are validated GUIDs and values are base64; no input text is interpolated.
          Console.Out.WriteLine("{\"id\":\"" + id + "\",\"ok\":true" +
              (field == null ? "" : ",\"" + field + "\":\"" + value + "\"") + "}");
        } catch (Exception error) {
          while (error.InnerException != null) error = error.InnerException;
          var native = error as Win32Exception;
          Console.Out.WriteLine("{\"id\":\"" + id + "\",\"ok\":false,\"nativeCode\":" +
              (native == null ? 0 : native.NativeErrorCode).ToString(System.Globalization.CultureInfo.InvariantCulture) + "}");
        }
      }
    } finally {
      foreach (var lease in leases.Values) {
        try { lease.Dispose(); } catch { /* Process exit still releases every OS handle. */ }
      }
    }
  }
}

public static class MaskPilotPrivateDirectory {
  const string Marker=".maskpilot-private-directory-v1";
  [StructLayout(LayoutKind.Sequential)] struct Information {
    public uint Attributes, CreationLow, CreationHigh, AccessLow, AccessHigh, WriteLow, WriteHigh;
    public uint Volume, SizeHigh, SizeLow, Links, IndexHigh, IndexLow;
  }
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern SafeFileHandle CreateFileW(string p,uint a,uint s,IntPtr d,uint c,uint f,IntPtr t);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetFileInformationByHandle(SafeFileHandle h,out Information i);
  [DllImport("kernel32.dll", SetLastError=true)] static extern bool GetFileInformationByHandleEx(SafeFileHandle h,int kind,IntPtr p,uint size);
  [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern uint GetFinalPathNameByHandleW(SafeFileHandle h,StringBuilder p,uint n,uint flags);
  [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr p);
  [DllImport("advapi32.dll", CharSet=CharSet.Unicode, SetLastError=true)] static extern bool ConvertStringSecurityDescriptorToSecurityDescriptorW(string s,uint v,out IntPtr d,out uint z);
  [DllImport("advapi32.dll", SetLastError=true)] static extern bool GetSecurityDescriptorDacl(IntPtr s,out bool p,out IntPtr d,out bool b);
  [DllImport("advapi32.dll")] static extern uint SetSecurityInfo(SafeFileHandle h,uint t,uint i,IntPtr o,IntPtr g,IntPtr d,IntPtr s);
  [DllImport("advapi32.dll")] static extern uint GetSecurityInfo(SafeFileHandle h,uint t,uint i,out IntPtr o,out IntPtr g,out IntPtr d,out IntPtr s,out IntPtr sd);
  [DllImport("advapi32.dll")] static extern uint GetSecurityDescriptorLength(IntPtr sd);
  static void Check(bool value) { if(!value)throw new Win32Exception(Marshal.GetLastWin32Error()); }
  static Information Info(SafeFileHandle h) { Information i;Check(GetFileInformationByHandle(h,out i));if((i.Attributes&0x400u)!=0 || i.Links!=1)throw new InvalidDataException();return i; }
  static string Final(SafeFileHandle h) { var b=new StringBuilder(32768);uint n=GetFinalPathNameByHandleW(h,b,32768,0);if(n==0||n>=32768)throw new InvalidDataException();return b.ToString(); }
  static RawSecurityDescriptor Security(SafeFileHandle h) {
    IntPtr o,g,d,s,sd;uint r=GetSecurityInfo(h,1,5,out o,out g,out d,out s,out sd);if(r!=0)throw new Win32Exception((int)r);
    try { uint n=GetSecurityDescriptorLength(sd);if(n==0||n>1024*1024)throw new InvalidDataException();var bytes=new byte[n];Marshal.Copy(sd,bytes,0,(int)n);return new RawSecurityDescriptor(bytes,0); }finally{LocalFree(sd);}
  }
  static string[] Principals(string user) { return new List<string>(new HashSet<string>(new[]{user,"S-1-5-18","S-1-5-32-544"})).ToArray(); }
  static bool IsPrivate(RawSecurityDescriptor sd,Dictionary<string,int> users) {
    if((sd.ControlFlags&ControlFlags.DiscretionaryAclProtected)==0 || sd.DiscretionaryAcl==null || sd.DiscretionaryAcl.Count!=users.Count)return false;
    var expected=new HashSet<string>(users.Keys);
    foreach(GenericAce raw in sd.DiscretionaryAcl){var ace=raw as CommonAce;if(ace==null || ace.AceType!=AceType.AccessAllowed || !users.ContainsKey(ace.SecurityIdentifier.Value) || ace.AccessMask!=users[ace.SecurityIdentifier.Value] || (ace.AceFlags&(AceFlags.ObjectInherit|AceFlags.ContainerInherit))!=(AceFlags.ObjectInherit|AceFlags.ContainerInherit) || !expected.Remove(ace.SecurityIdentifier.Value))return false;}
    return expected.Count==0;
  }
  static void Apply(SafeFileHandle h,string sddl,bool protect=true) {
    IntPtr sd=IntPtr.Zero;uint n;
    try { Check(ConvertStringSecurityDescriptorToSecurityDescriptorW(sddl,1,out sd,out n));bool present,def;IntPtr d;Check(GetSecurityDescriptorDacl(sd,out present,out d,out def));if(!present||d==IntPtr.Zero)throw new InvalidDataException();uint r=SetSecurityInfo(h,1,protect?0x80000004u:0x20000004u,IntPtr.Zero,IntPtr.Zero,d,IntPtr.Zero);if(r!=0)throw new Win32Exception((int)r); }finally{if(sd!=IntPtr.Zero)LocalFree(sd);}
  }
  sealed class Entry { public string Name; public bool Directory; }
  static List<Entry> Names(SafeFileHandle directory) {
    var names=new List<Entry>();IntPtr memory=Marshal.AllocHGlobal(65536);
    try {
      bool first=true;
      for(;;){if(!GetFileInformationByHandleEx(directory,first?11:10,memory,65536)){int e=Marshal.GetLastWin32Error();if(e==18)break;throw new Win32Exception(e);}first=false;int offset=0;
        for(;;){if(offset<0||offset>65536-104)throw new InvalidDataException();IntPtr entry=IntPtr.Add(memory,offset);uint next=(uint)Marshal.ReadInt32(entry,0);int length=Marshal.ReadInt32(entry,60);if(length<0||(length&1)!=0||length>65536-offset-104)throw new InvalidDataException();string name=Marshal.PtrToStringUni(IntPtr.Add(entry,104),length/2);
          if(name!="."&&name!=".."){if(String.IsNullOrEmpty(name)||name.IndexOfAny(new[]{'\\','/',':','\0'})>=0)throw new InvalidDataException();names.Add(new Entry { Name=name, Directory=(Marshal.ReadInt32(entry,56)&0x10)!=0 });if(names.Count>100000)throw new InvalidDataException();}
          if(next==0)break;if(next<104||next>65536-offset)throw new InvalidDataException();offset+=(int)next;
        }
      }
    }finally{Marshal.FreeHGlobal(memory);}
    return names;
  }
  static bool Cached(string path,string binding,HashSet<string> owners) {
    using(var h=CreateFileW(path+"\\"+Marker,0x80020000u,1,IntPtr.Zero,3,0x00200000u,IntPtr.Zero)){
      if(h.IsInvalid){int e=Marshal.GetLastWin32Error();if(e==2||e==3)return false;throw new Win32Exception(e);}Information i=Info(h);if((i.Attributes&0x10u)!=0||i.SizeHigh!=0||i.SizeLow>4096)throw new InvalidDataException();
      var sd=Security(h);if(sd.Owner==null||!owners.Contains(sd.Owner.Value))throw new InvalidDataException();
      using(var stream=new FileStream(h,FileAccess.Read)){var bytes=new byte[i.SizeLow];int off=0;while(off<bytes.Length){int n=stream.Read(bytes,off,bytes.Length-off);if(n==0)throw new InvalidDataException();off+=n;}return Encoding.UTF8.GetString(bytes)==binding;}
    }
  }
  static void InvalidateCache(string path,HashSet<string> owners) {
    using(var h=CreateFileW(path+"\\"+Marker,0xc0020000u,0,IntPtr.Zero,3,0x00200000u,IntPtr.Zero)) {
      if(h.IsInvalid){int error=Marshal.GetLastWin32Error();if(error==2||error==3)return;throw new Win32Exception(error);}
      Information info=Info(h);if((info.Attributes&0x10u)!=0||info.SizeHigh!=0||info.SizeLow>4096)throw new InvalidDataException();
      var sd=Security(h);if(sd.Owner==null||!owners.Contains(sd.Owner.Value))throw new InvalidDataException();
      if(info.SizeLow!=0)using(var stream=new FileStream(h,FileAccess.ReadWrite)){stream.SetLength(0);stream.Flush(true);}
    }
  }
  static void Stamp(string path,string binding) {
    using(var h=CreateFileW(path+"\\"+Marker,0xc0000000u,0,IntPtr.Zero,4,0x00200000u,IntPtr.Zero)){
      if(h.IsInvalid)throw new Win32Exception(Marshal.GetLastWin32Error());Information i=Info(h);if((i.Attributes&0x10u)!=0||i.SizeHigh!=0||i.SizeLow>4096)throw new InvalidDataException();
      using(var stream=new FileStream(h,FileAccess.ReadWrite)){byte[] bytes=Encoding.UTF8.GetBytes(binding);stream.SetLength(0);stream.Write(bytes,0,bytes.Length);stream.Flush(true);}
    }
  }
  sealed class Pinned { public SafeFileHandle Handle; public string Path; public bool Directory; }
  static void Gather(string path,string root,HashSet<string> owners,int depth,bool directory,ref int count,List<Pinned> pinned) {
    if(depth>128||++count>100000)throw new InvalidDataException();
    // Pin and validate the complete quiescent tree before changing descendant ACLs.
    var handle=CreateFileW(path,0x60081u,0,IntPtr.Zero,3,0x02200000u,IntPtr.Zero);
    try {
      if(handle.IsInvalid)throw new Win32Exception(Marshal.GetLastWin32Error());
      Information info=Info(handle);if(((info.Attributes&0x10u)!=0)!=directory)throw new InvalidDataException();
      string final=Final(handle);if(!final.StartsWith(root+"\\",StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
      var sd=Security(handle);if(sd.Owner==null||!owners.Contains(sd.Owner.Value))throw new InvalidDataException();
      var entry=new Pinned { Handle=handle,Path=final,Directory=directory };pinned.Add(entry);handle=null;
      if(directory)foreach(Entry child in Names(entry.Handle))Gather(final+"\\"+child.Name,root,owners,depth+1,child.Directory,ref count,pinned);
    } finally { if(handle!=null)handle.Dispose(); }
  }
  public static void Secure(string path,string purpose,bool cache) {
    if(String.IsNullOrEmpty(path)||!path.StartsWith("\\\\?\\",StringComparison.Ordinal)||path.Length>32760)throw new InvalidDataException();
    // Admit only ordinary absolute drive/UNC children, never volume roots or devices.
    string plain=path.Substring(4);
    bool drive=plain.Length>3&&Char.IsLetter(plain[0])&&plain[1]==':'&&plain[2]=='\\';
    bool unc=plain.StartsWith("UNC\\",StringComparison.OrdinalIgnoreCase)&&plain.Substring(4).Split('\\').Length>=3;
    if((!drive&&!unc)||plain.IndexOf('\0')>=0||plain.IndexOf('/')>=0)throw new InvalidDataException();
    if(purpose!="data"&&purpose!="installation")throw new InvalidDataException();
    var owners=new HashSet<string>(Principals(WindowsIdentity.GetCurrent().User.Value));
    var users=new Dictionary<string,int>();foreach(string sid in owners)users.Add(sid,0x1f01ff);
    if(purpose=="installation"){
      users.Add("S-1-15-3-1024-3424233489-972189580-2057154623-747635277-1604371224-316187997-3786583170-1043257646",0x1200a9);
      users.Add("S-1-15-3-1024-2302894289-466761758-1166120688-1039016420-2430351297-4240214049-4028510897-3317428798",0x1200a9);
    }
    string policy="D:P";foreach(var entry in users)policy+="(A;OICI;0x"+entry.Value.ToString("x",System.Globalization.CultureInfo.InvariantCulture)+";;;"+entry.Key+")";
    using(var h=CreateFileW(path,0x60081u,0,IntPtr.Zero,3,0x02200000u,IntPtr.Zero)){
      if(h.IsInvalid)throw new Win32Exception(Marshal.GetLastWin32Error());Information i=Info(h);if((i.Attributes&0x10u)==0)throw new InvalidDataException();string root=Final(h);if(!root.Equals(path.TrimEnd('\\'),StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();var sd=Security(h);if(sd.Owner==null||!owners.Contains(sd.Owner.Value))throw new InvalidDataException();
      string binding;using(var sha=SHA256.Create())binding="maskpilot.private-directory/v2:"+Convert.ToBase64String(sha.ComputeHash(Encoding.UTF8.GetBytes(root.ToUpperInvariant()+":"+i.Volume+":"+i.IndexHigh+":"+i.IndexLow+":"+policy)));
      if(cache&&purpose=="data"&&IsPrivate(sd,users)&&Cached(root,binding,owners))return;
      if(purpose=="data")InvalidateCache(root,owners);
      int count=1;var pinned=new List<Pinned>();
      try {
        foreach(Entry entry in Names(h))Gather(root+"\\"+entry.Name,root,owners,1,entry.Directory,ref count,pinned);
        // Parent ACL publication can propagate to children, so finish preflight first.
        Apply(h,policy);
        foreach(Pinned entry in pinned)Apply(entry.Handle,"D:",false);
        var paths=new HashSet<string>(StringComparer.Ordinal);foreach(Pinned entry in pinned)paths.Add(entry.Path);
        foreach(Entry entry in Names(h))if(!paths.Contains(root+"\\"+entry.Name))throw new InvalidDataException();
        foreach(Pinned entry in pinned)if(entry.Directory)foreach(Entry child in Names(entry.Handle))if(!paths.Contains(entry.Path+"\\"+child.Name))throw new InvalidDataException();
        if(!IsPrivate(Security(h),users))throw new InvalidDataException();
      } finally { for(int n=pinned.Count-1;n>=0;n--)pinned[n].Handle.Dispose(); }
      if(cache&&purpose=="data")Stamp(root,binding);
    }
  }
}
