"""Correct weight leakage on Varga's sleeves/coat and the bat's independent head.
Works on unpacked GLB, preserving exact topology, UVs, images, rest transforms and clips.
python3 tools/characters/varga_skin.py body|bat source.glb out.glb
Requires numpy, scipy, no extra texture or mesh libraries.
"""
import sys, json, struct
import numpy as np
from scipy.sparse import coo_matrix, diags
from scipy.sparse.csgraph import connected_components, dijkstra

def smooth(a,b,x):
    t=np.clip((x-a)/(b-a),0,1)
    return t*t*(3-2*t)

def load(path):
    data=open(path,'rb').read()
    assert data[:4]==b'glTF'
    l=struct.unpack_from('<I',data,12)[0]
    doc=json.loads(data[20:20+l])
    bin=bytearray(data[28+l:])
    def read(i,kind,n,copy=False):
        a=doc['accessors'][i];v=doc['bufferViews'][a['bufferView']]
        assert 'byteStride' not in v
        p=v.get('byteOffset',0)+a.get('byteOffset',0)
        q=np.frombuffer(bin,dtype=kind,count=a['count']*n,offset=p).reshape(-1,n)
        return q.copy() if copy else q
    return data,doc,bin,read

def write_glb(data,doc,bin,out):
    l=struct.unpack_from('<I',data,12)[0]
    # Only the BIN chunk changes; every JSON member, animation and texture is bit-identical.
    open(out,'wb').write(data[:28+l]+bin)

def process(kind,src,out):
    data,doc,buf,read=load(src)
    prim=doc['meshes'][0]['primitives'][0]
    a=prim['attributes'];p=read(a['POSITION'],'<f4',3,True)
    P=p[:,[0,2,1]].astype(float);P[:,1]*=-1 # Blender/game coordinates: x, back, up
    names=[doc['nodes'][n]['name'] for n in doc['skins'][0]['joints']]
    idx={n:i for i,n in enumerate(names)}
    J=read(a['JOINTS_0'],'u1',4);W=read(a['WEIGHTS_0'],'<f4',4)
    assert np.allclose(W.sum(1),1,atol=1e-4)
    it=doc['accessors'][prim['indices']]['componentType']
    tri=read(prim['indices'],'<u2' if it==5123 else '<u4',1,True).reshape(-1,3)
    # UV seams duplicate glTF vertices; solve on one welded position graph and write the same influence set back.
    Q,inv=np.unique(np.round(P,5),axis=0,return_inverse=True)
    n=len(Q);nb=len(names)
    bs=np.zeros((len(P),nb));np.add.at(bs,(np.arange(len(P))[:,None],J),W)
    ww=np.zeros((n,nb));np.add.at(ww,inv,bs);ww/=np.bincount(inv)[:,None]
    old=ww.copy()
    e=inv[tri[:,[0,1,1,2,2,0]].reshape(-1,2)]
    e=np.unique(np.sort(e,axis=1),axis=0);e=e[e[:,0]!=e[:,1]]
    length=np.linalg.norm(Q[e[:,0]]-Q[e[:,1]],axis=1)
    v0=np.r_[e[:,0],e[:,1]];v1=np.r_[e[:,1],e[:,0]]
    g=coo_matrix((np.r_[length,length],(v0,v1)),shape=(n,n)).tocsr()
    k,lab=connected_components(g,directed=False);sizes=np.bincount(lab)
    X,Y,Z=Q.T;AX=np.abs(X)
    def mask_comp(i):return lab==i
    comps=np.argsort(sizes)[::-1]
    if kind=='body':
        # Largest continuous piece: torso, two sleeves, hands. A-pose cuff ends hang below the actual forearm,
        # so the generic limb capsules gave its fabric to Hips. The cloth must move with the arm, not stretch
        # from forearm to waist. Geodesic distances keep the fix on the arm surface, not a nearby sash.
        main=mask_comp(comps[0])
        changed=np.zeros(n,dtype=bool)
        # A continuous chest/spine field in the body piece; unchanged head/collar, fingers and distal leg weights.
        trunk=np.zeros_like(ww)
        zkeys=[1.30,1.455,1.563,1.717,1.871]
        bkeys=['Hips','Spine02','Spine01','Spine','neck']
        for i in range(len(zkeys)-1):
            sel=(Z>=zkeys[i])&(Z<zkeys[i+1])
            t=smooth(zkeys[i],zkeys[i+1],Z[sel]);trunk[sel,idx[bkeys[i]]]=1-t;trunk[sel,idx[bkeys[i+1]]]=t
        trunk[Z<zkeys[0],idx['Hips']]=1;trunk[Z>=zkeys[-1],idx['neck']]=1
        torso=main&(AX<.25)&(Z>1.30)&(Z<1.79)
        torsoalpha=smooth(.0,.12,1.79-Z)*smooth(1.30,1.40,Z)*smooth(.0,.09,.25-AX)
        ww[torso]=(1-torsoalpha[torso,None])*old[torso]+torsoalpha[torso,None]*trunk[torso]
        changed|=torso
        for side,sign in [('Left',1),('Right',-1)]:
            sx=sign*X
            # The arm's distal cloth is well separated from the torso in the source mesh. Two graph seeds isolate
            # the upper arm and cuff; the root blend runs through the shoulder rather than through air.
            arm_seed=np.flatnonzero(main&(sx>.285)&(Z<1.65)&(Z>1.05))
            torso_seed=np.flatnonzero(main&(AX<.13)&(Z>1.24)&(Z<1.86))
            da=dijkstra(g,indices=arm_seed,min_only=True);dt=dijkstra(g,indices=torso_seed,min_only=True)
            delta=np.zeros(n);finite=np.isfinite(da)&np.isfinite(dt);delta[finite]=dt[finite]-da[finite]
            armness=smooth(-.15,.21,delta)*main*smooth(.095,.16,sx)*(Z>1.02)*(Z<1.86)
            armness*=1-smooth(1.74,1.86,Z)
            # Protect the hand and all digits. Select the actual finger weighting only on the distal hand.
            handids=[i for i,nm in enumerate(names) if nm.startswith(side+'Hand')]
            handtot=old[:,handids].sum(1)
            elbow=np.array([sign*.335,.036,1.509]);wrist=np.array([sign*(.510 if sign==1 else .514),.021,1.227])
            d=wrist-elbow;L=np.linalg.norm(d);d/=L;t=(Q-elbow)@d
            fore=smooth(-.13,.105,t)
            f=smooth(.35,.86,handtot)*smooth(L-.08,L+.065,t)*smooth(.425,.53,sx)
            # The pointed cuff's fabric has no hand involvement: remove stray hand weights from the cloth.
            # Fingertips themselves have almost entirely hand-chain weights, so their original weights are retained.
            target=np.zeros_like(ww);target[:,idx[side+'Arm']]=1-fore;target[:,idx[side+'ForeArm']]=fore
            target*=1-f[:,None]
            target[:,handids]+=np.divide(old[:,handids],handtot[:,None],out=np.zeros((n,len(handids))),where=handtot[:,None]>1e-8)*f[:,None]
            # Body's material and skin are anatomically contiguous at the shoulder.
            # The blend uses a smooth spatial margin; no Hips weights survive on the hanging cuff.
            w=armness.copy()
            distal=main&(sx>.255)&(Z>1.045)&(Z<1.62)&(da<.14)
            w[distal]=np.maximum(w[distal],smooth(.22,.29,sx[distal]))
            # Keep the original pure hand-chain weights except at the wrist joint.
            protected=main&(sx>.485)&(Z<1.21)&(handtot>.90)
            w[protected]=0
            ww=(1-w[:,None])*ww+w[:,None]*target
            changed|=w>.015
        # The lower continuous bodice/sash follows the pelvis with a small, smooth share of each thigh.
        # Its boundary fades by height and width; hard clipping of a red fabric region would make a new seam.
        lower=main&(AX<.34)&(Z<1.40)
        alpha=(1-smooth(1.23,1.40,Z[lower]))*(1-smooth(.24,.34,AX[lower]))
        leg=.18*(1-smooth(.87,1.30,Z[lower]))*smooth(.02,.25,AX[lower])
        frac=smooth(-.15,.15,X[lower]);target=np.zeros((int(lower.sum()),nb))
        target[:,idx['Hips']]=1-leg;target[:,idx['LeftUpLeg']]=leg*frac;target[:,idx['RightUpLeg']]=leg*(1-frac)
        ww[lower]=(1-alpha[:,None])*ww[lower]+alpha[:,None]*target
        changed|=lower
        # The second-largest piece is the head (unchanged). The large separate coat panels and sash are
        # deliberately cloth-like, not skin tightly stuck to the trousers. Hips anchors the belt; each hem
        # inherits a bounded, smoothly increasing share of the leg on its side. No stray forearm/hand weights.
        for c in comps:
            sel=mask_comp(c);pts=Q[sel];lo=pts.min(0);hi=pts.max(0)
            if c==comps[0] or lo[2]<.19 or hi[2]>1.43 or len(pts)<40:continue
            span=hi-lo
            garment=(span[0]>.48 and lo[2]<.95 and hi[2]>1.18) or (lo[2]>.48 and lo[2]<1.0 and hi[2]>1.11 and abs(pts[:,0].mean())>.09 and span[0]>.20)
            if not garment:continue
            # Front sash and outer skirt are separate components. No vertex from the actual trousers is selected:
            # the trousers are narrow, central and show two limbs under the coat.
            if span[0]<.48 and abs(pts[:,0].mean())<.14:continue
            z=Z[sel];x=X[sel];ax=AX[sel]
            p=1-smooth(.60,1.32,z)
            share=.34*p*smooth(.06,.32,ax)
            # Small asymmetrical belt/sash pieces only use a modest hip/leg mix, stronger as they hang.
            if span[0]<.48:share=.22*p*smooth(.06,.25,ax)
            frac=smooth(-.17,.17,x)
            ww[sel]=0;ww[sel,idx['Hips']]=1-share
            ww[sel,idx['LeftUpLeg']]=share*frac;ww[sel,idx['RightUpLeg']]=share*(1-frac)
            changed|=sel
            print('garment component',int(c),len(pts),'range',lo.round(3),hi.round(3))
        # Trousers: the groin's narrow shared seam should follow the pelvis, not both diverging thigh bones.
        for c in comps:
            sel=mask_comp(c); pts=Q[sel];lo=pts.min(0);hi=pts.max(0)
            if not (300<len(pts)<600 and .40<lo[2]<.55 and hi[2]>1.30 and hi[0]-lo[0]<.52):continue
            hip=np.maximum((1-smooth(.055,.19,AX[sel]))*smooth(1.00,1.19,Z[sel]), .82*smooth(1.15,1.37,Z[sel]))
            ww[sel]*=1-hip[:,None];ww[sel,idx['Hips']]+=hip
            print('trousers',int(c),len(pts))
        for c in comps:
            sel=mask_comp(c);pts=Q[sel];lo=pts.min(0);hi=pts.max(0)
            if 40<len(pts)<100 and lo[2]>.98 and hi[2]<1.42 and hi[1]<-.145:
                ww[sel]=0;ww[sel,idx['Hips']]=1
        # Smooth actual trouser weight transitions near the upper seam, not the calves.
        for c in comps:
            sel=mask_comp(c);pts=Q[sel];lo=pts.min(0);hi=pts.max(0)
            if not (300<len(pts)<600 and .40<lo[2]<.55 and hi[2]>1.30 and hi[0]-lo[0]<.52):continue
            w=sel*smooth(.99,1.14,Z)
            ew=1/np.maximum(length,.005);a=coo_matrix((np.r_[ew,ew],(v0,v1)),shape=(n,n)).tocsr()
            M=diags(1/np.maximum(np.asarray(a.sum(1)).ravel(),1e-9))@a
            for _ in range(14):ww=(1-.6*w[:,None])*ww+.6*w[:,None]*(M@ww)
        # Smooth the corrected continuous shoulder/arm regions (not fingers or face). Length-weighted adjacency
        # explicitly treats close edges more strongly, removing discontinuous weights across tiny triangles.
        strength=changed.astype(float)
        strength[main&(Z<1.20)&(AX>.49)]=0
        strength[~main]=0 # separate cloth panels already have an analytic smooth field
        strength[Z>1.82]=0
        edgeweight=1/np.maximum(length,.006)**1.0
        A=coo_matrix((np.r_[edgeweight,edgeweight],(v0,v1)),shape=(n,n)).tocsr()
        D=np.asarray(A.sum(1)).ravel(); M=diags(1/np.maximum(D,1e-9))@A
        anchor=ww.copy()
        for _ in range(27):
            avg=M@ww
            m=.65*strength[:,None]
            ww=(1-m)*ww+m*(.97*avg+.03*anchor)
    else:
        # The bat's face/ears are a separate connected component from the body/wings. Original distance masks
        # leaked wing weights into face near the ear root; remove every wing influence from that component.
        for c in comps:
            sel=mask_comp(c);pts=Q[sel];lo=pts.min(0);hi=pts.max(0)
            if hi[2]>.62 and np.max(np.abs(pts[:,0]))<.40 and lo[2]>.35:
                local=ww[sel].copy()
                wings=[i for i,nm in enumerate(names) if nm.startswith('Wing')]
                leak=local[:,wings].sum(1);local[:,wings]=0
                # Head belongs to Head, transition toward the torso at the neck. Ears retain their own articulation.
                h=smooth(.40,.61,Z[sel])
                local[:,idx['Head']]+=leak*h
                local[:,idx['Body']]+=leak*(1-h)
                ww[sel]=local
                print('isolated head component',int(c),int(sel.sum()),'wing leak',round(float(leak.sum()),2))
        # Remove head/ear contamination from the membrane itself outside the central body.
        wing_mask=mask_comp(comps[0]) & (AX>.29)
        headids=[idx[nm] for nm in ('Head','EarL','EarR')]
        for side,sign in [('L',1),('R',-1)]:
            sel=wing_mask&(sign*X>0)
            t=smooth(.29,.43,AX[sel])
            leak=ww[np.ix_(sel,headids)].sum(1)*t
            ww[np.ix_(sel,headids)]*=1-t[:,None]
            ww[sel,idx['Wing'+side]]+=leak
        # Spread the remaining root bend over a wider body/membrane strip. Normalise the existing wing family;
        # the forewing and fingers still keep the characteristic phase offset.
        for side,sign in [('L',1),('R',-1)]:
            sel=mask_comp(comps[0])&(sign*X>0)&(AX>.14)&(AX<.53)&(Z>.12)&(Z<.64)&(Y>.015)
            ids=[i for i,nm in enumerate(names) if nm.startswith('Wing') and nm.endswith(side)]
            hold=ww[np.ix_(sel,ids)];total=hold.sum(1)
            target=np.zeros_like(hold);target[:,ids.index(idx['Wing'+side])]=1
            np.divide(hold,total[:,None],out=target,where=total[:,None]>1e-6)
            t=smooth(.14,.46,AX[sel])
            mix=smooth(.14,.22,AX[sel])*(1-smooth(.40,.53,AX[sel]))*smooth(.015,.055,Y[sel])
            candidate=np.zeros((int(sel.sum()),nb));candidate[:,idx['Body']]=1-t;candidate[:,ids]=target*t[:,None]
            ww[sel]=(1-mix[:,None])*ww[sel]+mix[:,None]*candidate
        # A light local Laplacian on the membrane and its root; keep head and toes stable.
        mask=mask_comp(comps[0])*(smooth(.17,.35,AX))*(1-smooth(.85,1.12,AX))
        eweight=1/np.maximum(length,.005)
        A=coo_matrix((np.r_[eweight,eweight],(v0,v1)),shape=(n,n)).tocsr()
        m=diags(1/np.maximum(np.asarray(A.sum(1)).ravel(),1e-9))@A
        target=ww.copy()
        for _ in range(10):
            a=.48*mask[:,None];ww=(1-a)*ww+a*(.88*(m@ww)+.12*target)
    ww=np.maximum(0,ww);top=np.argsort(-ww,axis=1)[:,:4];v=np.take_along_axis(ww,top,axis=1)
    v[v<.0005]=0;v/=v.sum(1)[:,None]
    assert np.isfinite(v).all() and np.max(np.abs(v.sum(1)-1))<1e-6
    J[:]=top[inv].astype(J.dtype);W[:]=v[inv].astype(W.dtype)
    print(kind,'unique positions',n,'triangles',len(tri),'modified',int((np.abs(ww-old).sum(1)>.01).sum()))
    write_glb(data,doc,buf,out)
if __name__=='__main__':process(*sys.argv[1:])
