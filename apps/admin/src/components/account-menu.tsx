'use client';

import { CircleUserRoundIcon, LogOutIcon } from 'lucide-react';
import { toast } from 'sonner';

import type { StaffRole } from '@celis/contracts';

import { errorText, useMessages } from '@/components/messages';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { loadPage } from '@/lib/navigate';
import { postJson } from '@/lib/post';

export function AccountMenu({ name, role }: { name: string | null; role: StaffRole }) {
  const messages = useMessages();
  const signOut = async () => {
    try {
      await postJson('/api/auth/logout');
      loadPage('/login');
    } catch (error) {
      toast.error(errorText(messages, error));
    }
  };
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={messages.common.account}>
          <CircleUserRoundIcon aria-hidden className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>
          {name && <span className="block text-sm text-foreground">{name}</span>}
          {messages.roles[role]}
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => void signOut()}>
          <LogOutIcon aria-hidden />
          {messages.common.signOut}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
