#include <bits/stdc++.h>
using namespace std;
extern "C"{
void*eglGetPlatformDisplay(int,void*,void*);int eglInitialize(void*,int*,int*);int eglBindAPI(int);int eglChooseConfig(void*,int*,void**,int,int*);void*eglCreatePbufferSurface(void*,void*,int*);void*eglCreateContext(void*,void*,void*,int*);int eglMakeCurrent(void*,void*,void*,void*);
void glClearColor(float,float,float,float);void glClear(int);void glMatrixMode(int);void glLoadIdentity();void glFrustum(double,double,double,double,double,double);void glTranslatef(float,float,float);void glRotatef(float,float,float,float);void glEnable(int);void glEnableClientState(int);void glVertexPointer(int,int,int,void*);void glColorPointer(int,int,int,void*);void glDrawArrays(int,int,int);void glReadPixels(int,int,int,int,int,int,void*);void glFogf(int,float);void glFogfv(int,float*);const char*glGetString(int);
}
struct P{float x,y,z,r,g,b;};
int main(int ac,char**av){
int w=atoi(av[1]),h=atoi(av[2]),n=atoi(av[3]);
auto d=eglGetPlatformDisplay(0x31DD,nullptr,nullptr);int a,b;assert(eglInitialize(d,&a,&b));eglBindAPI(0x30A2);
int cf[]={0x3033,1,0x3040,8,0x3025,24,0x3024,8,0x3023,8,0x3022,8,0x3038},cnt;void* config;assert(eglChooseConfig(d,cf,&config,1,&cnt)&&cnt);
int size[]={0x3057,w,0x3056,h,0x3038};auto s=eglCreatePbufferSurface(d,config,size),ctx=eglCreateContext(d,config,nullptr,nullptr);assert(eglMakeCurrent(d,s,s,ctx));cerr<<glGetString(0x1F01)<<endl;
ifstream in("bench.bin",ios::binary|ios::ate);vector<P> pts(in.tellg()/sizeof(P));in.seekg(0);in.read((char*)pts.data(),pts.size()*sizeof(P));cerr<<pts.size()/3<<" faces\n";
for(int i=0;i+2<pts.size();i+=3){
auto p=pts[i],q=pts[i+1],r=pts[i+2];
float x=(q.y-p.y)*(r.z-p.z)-(q.z-p.z)*(r.y-p.y),y=(q.z-p.z)*(r.x-p.x)-(q.x-p.x)*(r.z-p.z),z=(q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x);
float l=.62+.47*max(0.,(-.47*x+.79*y+.38*z)/sqrt(x*x+y*y+z*z+1e-15));
for(int j=i;j<i+3;j++){pts[j].r*=l*1.045;pts[j].g*=l;pts[j].b*=l*.97;}
}
vector<P> shadows;for(size_t i=0;i<pts.size();i+=3){if(pts[i].y<.45||pts[i].y>16)continue;for(int j=0;j<3;j++){auto p=pts[i+j];p.x+=p.y*.45;p.z-=p.y*.34;p.y=.024;p.r=.28;p.g=.47;p.b=.235;shadows.push_back(p);}}pts.insert(pts.end(),shadows.begin(),shadows.end());
glEnable(2929);glEnable(2912);float fog[]={.72,.87,.91,1};glFogfv(2918,fog);glFogf(2917,2049);glFogf(2914,.0065);
glClearColor(.72,.87,.91,1);glMatrixMode(5889);glLoadIdentity();double f=.0520567;glFrustum(-f*w/h,f*w/h,-f,f,.1,230);glMatrixMode(5888);
glEnableClientState(32884);glEnableClientState(32886);
glVertexPointer(3,5126,sizeof(P),pts.data());glColorPointer(3,5126,sizeof(P),&pts[0].r);
vector<unsigned char> rgb(w*h*3);auto start=chrono::steady_clock::now();
for(int i=0;i<n;i++){
float u=0;
glClear(16640);glLoadIdentity();glRotatef(22.8337,1,0,0);glTranslatef(0,-9,-24);glDrawArrays(4,0,pts.size());glReadPixels(0,0,w,h,6407,5121,rgb.data());if(i==9)start=chrono::steady_clock::now();
}
double seconds=chrono::duration<double>(chrono::steady_clock::now()-start).count();cerr<<(n-10)/seconds<<" FPS "<<seconds*1000/(n-10)<<" ms\n";
}
