'use client';

import { PencilIcon, PlusIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';

import {
  CreateCityBodySchema,
  CreateDistrictBodySchema,
  CreateRegionBodySchema,
  UpdateCityBodySchema,
  UpdateDistrictBodySchema,
  UpdateRegionBodySchema,
} from '@celis/contracts';
import type { AdminCity, AdminDistrict, AdminRegion } from '@celis/contracts';
import { formatMessage } from '@celis/i18n/admin';

import { useLocale, useMessages } from '@/components/messages';
import { ConfirmDialog } from '@/components/settings/confirm-dialog';
import {
  Field,
  NamesFields,
  NO_NAMES,
  NOTHING_WRONG,
  TextField,
  wrongFields,
  wrongFieldsOf,
} from '@/components/settings/fields';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogTitle,
} from '@/components/ui/dialog';
import { Select } from '@/components/ui/select';
import { postJson } from '@/lib/post';
import { nameIn, toNumber, toSlug } from '@/lib/settings';
import { useChange } from '@/lib/use-change';

type Kind = 'regions' | 'cities' | 'districts';
type Place = AdminRegion | AdminCity | AdminDistrict;
/** `place` undefined: a new one in `parentId`. */
interface Editing {
  kind: Kind;
  parentId: string | null;
  place?: Place;
}

const SCHEMAS = {
  regions: [CreateRegionBodySchema, UpdateRegionBodySchema],
  cities: [CreateCityBodySchema, UpdateCityBodySchema],
  districts: [CreateDistrictBodySchema, UpdateDistrictBodySchema],
} as const;

export function LocationsEditor({ regions }: { regions: AdminRegion[] }) {
  const { places, forms, catalog } = useMessages();
  const locale = useLocale();
  const { change, isPending } = useChange();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [deleting, setDeleting] = useState<{ kind: Kind; place: Place } | null>(null);
  const [launching, setLaunching] = useState<AdminCity | null>(null);
  const nameOf = (place: Place) => nameIn(place.names, locale);

  const tools = (kind: Kind, parentId: string | null, place: Place) => (
    <span className="ms-auto flex">
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={`${forms.edit}: ${nameOf(place)}`}
        onClick={() => {
          setEditing({ kind, parentId, place });
        }}
      >
        <PencilIcon aria-hidden />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        className="size-8"
        aria-label={`${forms.delete}: ${nameOf(place)}`}
        onClick={() => {
          setDeleting({ kind, place });
        }}
      >
        <Trash2Icon aria-hidden />
      </Button>
    </span>
  );
  const add = (label: string, kind: Kind, parentId: string | null) => (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        setEditing({ kind, parentId });
      }}
    >
      <PlusIcon aria-hidden />
      {label}
    </Button>
  );

  return (
    <>
      <div className="space-y-4">
        {regions.map((region) => (
          <Card key={region.id} role="region" aria-label={nameOf(region)}>
            <div className="flex items-center gap-2">
              <h2 className="font-semibold">{nameOf(region)}</h2>
              {tools('regions', null, region)}
            </div>
            {region.cities.length === 0 && (
              <p className="my-3 text-sm text-muted-foreground">{places.noCities}</p>
            )}
            <ul className="my-3 divide-y border-y empty:hidden">
              {region.cities.map((city) => (
                <li key={city.id} className="py-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <input
                      type="checkbox"
                      role="switch"
                      className="size-4 accent-primary"
                      aria-label={formatMessage(places.launch, { name: nameOf(city) })}
                      checked={city.isLaunchCity}
                      onChange={() => {
                        setLaunching(city);
                      }}
                    />
                    <h3 className="font-medium">{nameOf(city)}</h3>
                    {city.isLaunchCity && <Badge tone="good">{places.launchBadge}</Badge>}
                    {city.listings > 0 && (
                      <span className="text-xs text-muted-foreground">
                        {`${catalog.allListings}: ${String(city.listings)}`}
                      </span>
                    )}
                    {tools('cities', region.id, city)}
                  </div>
                  <details className="ms-7 text-sm">
                    <summary className="cursor-pointer py-1 text-muted-foreground">
                      {formatMessage(places.districts, { count: city.districts.length })}
                    </summary>
                    {city.districts.length === 0 && <p className="py-1">{places.noDistricts}</p>}
                    <ul className="mb-2 grid gap-x-6 sm:grid-cols-2">
                      {city.districts.map((district) => (
                        <li key={district.id} className="flex items-center gap-2">
                          {nameOf(district)}
                          {tools('districts', city.id, district)}
                        </li>
                      ))}
                    </ul>
                    {add(places.addDistrict, 'districts', city.id)}
                  </details>
                </li>
              ))}
            </ul>
            {add(places.addCity, 'cities', region.id)}
          </Card>
        ))}
        {add(places.addRegion, 'regions', null)}
      </div>
      {editing && (
        <PlaceDialog
          editing={editing}
          regions={regions}
          onClose={() => {
            setEditing(null);
          }}
        />
      )}
      {deleting && (
        <ConfirmDialog
          title={formatMessage(places.deleteTitle, { name: nameOf(deleting.place) })}
          text={places.deleteText}
          action={forms.delete}
          isPending={isPending}
          onClose={() => {
            setDeleting(null);
          }}
          onConfirm={() => {
            const close = () => {
              setDeleting(null);
            };
            change(() => postJson(`/api/${deleting.kind}/${deleting.place.id}/delete`), {
              done: formatMessage(forms.deleted, { name: nameOf(deleting.place) }),
              onDone: close,
              onError: () => {
                close();
                return false;
              },
            });
          }}
        />
      )}
      {launching && (
        <ConfirmDialog
          title={formatMessage(launching.isLaunchCity ? places.closeTitle : places.openTitle, {
            name: nameOf(launching),
          })}
          text={launching.isLaunchCity ? places.closeText : places.openText}
          action={launching.isLaunchCity ? places.close : places.open}
          isDestructive={launching.isLaunchCity}
          isPending={isPending}
          onClose={() => {
            setLaunching(null);
          }}
          onConfirm={() => {
            const isLaunchCity = !launching.isLaunchCity;
            change(() => postJson(`/api/cities/${launching.id}/update`, { isLaunchCity }), {
              done: formatMessage(isLaunchCity ? places.opened : places.closed, {
                name: nameOf(launching),
              }),
              onDone: () => {
                setLaunching(null);
              },
            });
          }}
        />
      )}
    </>
  );
}

function PlaceDialog({
  editing: { kind, parentId, place },
  regions,
  onClose,
}: {
  editing: Editing;
  regions: AdminRegion[];
  onClose: () => void;
}) {
  const { places, forms } = useMessages();
  const locale = useLocale();
  const { change, isPending } = useChange();
  const center = place && 'center' in place ? place.center : null;
  const [names, setNames] = useState(place?.names ?? NO_NAMES);
  const [slug, setSlug] = useState('');
  const [regionId, setRegionId] = useState(parentId ?? '');
  const [lat, setLat] = useState(center ? String(center.lat) : '');
  const [lng, setLng] = useState(center ? String(center.lng) : '');
  const [wrong, setWrong] = useState(NOTHING_WRONG);

  const save = () => {
    const [latitude, longitude] = [toNumber(lat), toNumber(lng)];
    const input = {
      names,
      ...(place ? {} : { slug }),
      ...(kind === 'regions'
        ? {}
        : {
            // With only one of the two, the check refuses the missing one.
            center:
              latitude === null && longitude === null ? null : { lat: latitude, lng: longitude },
          }),
      ...(kind === 'cities' ? { regionId } : {}),
      ...(kind === 'districts' && !place ? { cityId: parentId } : {}),
    };
    const body = SCHEMAS[kind][place ? 1 : 0].safeParse(input);
    if (!body.success) {
      setWrong(wrongFields(body.error.issues));
      return;
    }
    setWrong(NOTHING_WRONG);
    change(() => postJson(place ? `/api/${kind}/${place.id}/update` : `/api/${kind}`, body.data), {
      done: formatMessage(forms.saved, { name: names.so }),
      onDone: onClose,
      onError: ({ details }) => {
        setWrong(wrongFieldsOf(details));
        return false;
      },
    });
  };

  const newTitles = {
    regions: places.addRegion,
    cities: places.addCity,
    districts: places.addDistrict,
  };
  return (
    <Dialog
      open
      onOpenChange={(isOpen) => {
        if (!isOpen) onClose();
      }}
    >
      <DialogContent
        closeLabel={forms.cancel}
        className="max-w-2xl"
        aria-describedby={undefined}
        onInteractOutside={(event) => {
          event.preventDefault();
        }}
      >
        <DialogTitle className="pe-8 text-lg font-semibold">
          {place
            ? formatMessage(places.editTitle, { name: nameIn(place.names, locale) })
            : newTitles[kind]}
        </DialogTitle>
        <form
          noValidate
          className="mt-4 space-y-5"
          onSubmit={(event) => {
            event.preventDefault();
            save();
          }}
        >
          <NamesFields
            areAllNeeded
            value={names}
            onChange={setNames}
            wrong={wrong}
            path="names"
            onBlur={() => {
              if (!place && slug === '') setSlug(toSlug(names.en || names.so));
            }}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            {!place && (
              <TextField
                label={forms.slug}
                hint={forms.slugHint}
                isWrong={wrong.has('slug')}
                value={slug}
                onChange={(event) => {
                  setSlug(event.target.value);
                }}
              />
            )}
            {kind === 'cities' && (
              <Field label={places.region} isWrong={wrong.has('regionId')}>
                {(control) => (
                  <Select
                    {...control}
                    value={regionId}
                    onChange={(event) => {
                      setRegionId(event.target.value);
                    }}
                  >
                    {regions.map((region) => (
                      <option key={region.id} value={region.id}>
                        {nameIn(region.names, locale)}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            )}
          </div>
          {kind !== 'regions' && (
            <div>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label={places.lat}
                  isWrong={wrong.has('center.lat')}
                  inputMode="decimal"
                  value={lat}
                  onChange={(event) => {
                    setLat(event.target.value);
                  }}
                />
                <TextField
                  label={places.lng}
                  isWrong={wrong.has('center.lng')}
                  inputMode="decimal"
                  value={lng}
                  onChange={(event) => {
                    setLng(event.target.value);
                  }}
                />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{places.centerHint}</p>
            </div>
          )}
          <DialogFooter>
            <DialogClose asChild>
              <Button variant="outline">{forms.cancel}</Button>
            </DialogClose>
            <Button type="submit" disabled={isPending}>
              {forms.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
