import { NextResponse } from 'next/server';
import { POLICY_TEMPLATES } from '../../../engine/policy-templates';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ templates: POLICY_TEMPLATES }, { status: 200 });
}
