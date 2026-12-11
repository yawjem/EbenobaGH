'use client';
import { Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import ProductForm from '@/components/seller/ProductForm';
function Inner() { const clone = useSearchParams().get('clone') ?? undefined; return <ProductForm cloneFrom={clone} />; }
export default function NewProduct() { return <Suspense fallback={<div className="st-skel" style={{ height: 300 }} />}><Inner /></Suspense>; }
