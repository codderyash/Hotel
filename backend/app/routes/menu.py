"""Category and Menu Item CRUD + local image upload routes."""

from pathlib import Path
import re
import secrets
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.config import MENU_UPLOADS_DIR
from app.database import get_db
from app.models import Category, MenuItem, Restaurant, User
from app.schemas.schemas import (
    CategoryCreateRequest,
    CategoryOut,
    CategoryUpdateRequest,
    MenuItemCreateRequest,
    MenuItemOut,
    MenuItemUpdateRequest,
)
from app.security.auth import require_roles, resolve_restaurant_scope
from app.services.order_service import compute_effective_price
from app.utils.audit import write_audit_log

router = APIRouter(prefix="/api/menu", tags=["Menu"])

ALLOWED_IMAGE_EXTS = {".png", ".jpg", ".jpeg", ".webp", ".svg"}


def _slugify(value: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", value.lower()).strip("-")
    return slug or f"cat-{secrets.token_hex(3)}"


def _serialize_item(item: MenuItem) -> MenuItemOut:
    return MenuItemOut(
        id=item.id,
        restaurant_id=item.restaurant_id,
        category_id=item.category_id,
        category_name=item.category.name if item.category else None,
        name=item.name,
        description=item.description,
        price=item.price,
        discount_percent=item.discount_percent,
        effective_price=compute_effective_price(item.price, item.discount_percent),
        special_offer_label=item.special_offer_label,
        image_url=item.image_url,
        is_veg=item.is_veg,
        is_available=item.is_available,
        is_featured=item.is_featured,
        spice_level=item.spice_level,
        prep_time_minutes=item.prep_time_minutes,
        display_order=item.display_order,
    )


def _default_restaurant_id(db: Session) -> int:
    rest = db.query(Restaurant).filter(Restaurant.is_active == True).first()  # noqa: E712
    return rest.id if rest else 1


@router.get("/categories", response_model=List[CategoryOut])
def list_categories(
    include_inactive: bool = False,
    db: Session = Depends(get_db),
):
    rest_id = _default_restaurant_id(db)
    query = db.query(Category).filter(Category.restaurant_id == rest_id)
    if not include_inactive:
        query = query.filter(Category.is_active == True)  # noqa: E712
    cats = query.order_by(Category.display_order.asc(), Category.name.asc()).all()

    counts = dict(
        db.query(MenuItem.category_id, func.count(MenuItem.id))
        .filter(MenuItem.restaurant_id == rest_id)
        .group_by(MenuItem.category_id)
        .all()
    )
    return [
        CategoryOut(
            id=c.id,
            restaurant_id=c.restaurant_id,
            name=c.name,
            slug=c.slug,
            description=c.description,
            icon=c.icon,
            display_order=c.display_order,
            is_active=c.is_active,
            item_count=counts.get(c.id, 0),
        )
        for c in cats
    ]


@router.post("/categories", response_model=CategoryOut, status_code=201)
def create_category(
    payload: CategoryCreateRequest,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    base_slug = _slugify(payload.name)
    slug = base_slug
    counter = 1
    while (
        db.query(Category)
        .filter(Category.restaurant_id == rest_id, Category.slug == slug)
        .first()
    ):
        counter += 1
        slug = f"{base_slug}-{counter}"

    cat = Category(
        restaurant_id=rest_id,
        name=payload.name.strip(),
        slug=slug,
        description=payload.description,
        icon=payload.icon,
        display_order=payload.display_order,
        is_active=payload.is_active,
    )
    db.add(cat)
    write_audit_log(
        db,
        action="category.created",
        entity_type="category",
        entity_id=cat.name,
        user=current_user,
    )
    db.commit()
    db.refresh(cat)
    return CategoryOut(
        id=cat.id,
        restaurant_id=cat.restaurant_id,
        name=cat.name,
        slug=cat.slug,
        description=cat.description,
        icon=cat.icon,
        display_order=cat.display_order,
        is_active=cat.is_active,
        item_count=0,
    )


@router.put("/categories/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: int,
    payload: CategoryUpdateRequest,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    cat = (
        db.query(Category)
        .filter(Category.id == category_id, Category.restaurant_id == rest_id)
        .first()
    )
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")
    for k, v in payload.model_dump(exclude_unset=True).items():
        setattr(cat, k, v)
    db.commit()
    db.refresh(cat)
    count = (
        db.query(func.count(MenuItem.id))
        .filter(MenuItem.category_id == cat.id)
        .scalar()
        or 0
    )
    return CategoryOut(
        id=cat.id,
        restaurant_id=cat.restaurant_id,
        name=cat.name,
        slug=cat.slug,
        description=cat.description,
        icon=cat.icon,
        display_order=cat.display_order,
        is_active=cat.is_active,
        item_count=count,
    )


@router.delete("/categories/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(
    category_id: int,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    cat = (
        db.query(Category)
        .filter(Category.id == category_id, Category.restaurant_id == rest_id)
        .first()
    )
    if not cat:
        raise HTTPException(status_code=404, detail="Category not found.")
    has_items = db.query(MenuItem.id).filter(MenuItem.category_id == cat.id).first()
    if has_items:
        raise HTTPException(
            status_code=409,
            detail="Cannot delete category containing menu items. Move or remove items first.",
        )
    db.delete(cat)
    db.commit()


@router.get("/items", response_model=List[MenuItemOut])
def list_menu_items(
    category_id: Optional[int] = None,
    search: Optional[str] = Query(default=None, max_length=100),
    is_veg: Optional[bool] = None,
    available_only: bool = False,
    db: Session = Depends(get_db),
):
    rest_id = _default_restaurant_id(db)
    query = (
        db.query(MenuItem)
        .options(joinedload(MenuItem.category))
        .filter(MenuItem.restaurant_id == rest_id)
    )
    if category_id is not None:
        query = query.filter(MenuItem.category_id == category_id)
    if is_veg is not None:
        query = query.filter(MenuItem.is_veg == is_veg)
    if available_only:
        query = query.filter(MenuItem.is_available == True)  # noqa: E712
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        query = query.filter(
            (MenuItem.name.ilike(pattern)) | (MenuItem.description.ilike(pattern))
        )

    items = query.order_by(MenuItem.display_order.asc(), MenuItem.name.asc()).all()
    return [_serialize_item(item) for item in items]


@router.post("/items", response_model=MenuItemOut, status_code=201)
def create_menu_item(
    payload: MenuItemCreateRequest,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    cat = (
        db.query(Category)
        .filter(Category.id == payload.category_id, Category.restaurant_id == rest_id)
        .first()
    )
    if not cat:
        raise HTTPException(status_code=404, detail="Selected category not found.")

    item = MenuItem(restaurant_id=rest_id, **payload.model_dump())
    db.add(item)
    write_audit_log(
        db,
        action="menu_item.created",
        entity_type="menu_item",
        entity_id=payload.name,
        user=current_user,
        details={"price": str(payload.price)},
    )
    db.commit()
    loaded = (
        db.query(MenuItem)
        .options(joinedload(MenuItem.category))
        .filter(MenuItem.id == item.id)
        .first()
    )
    return _serialize_item(loaded)


@router.put("/items/{item_id}", response_model=MenuItemOut)
def update_menu_item(
    item_id: int,
    payload: MenuItemUpdateRequest,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    item = (
        db.query(MenuItem)
        .options(joinedload(MenuItem.category))
        .filter(MenuItem.id == item_id, MenuItem.restaurant_id == rest_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found.")

    updates = payload.model_dump(exclude_unset=True)
    if "category_id" in updates:
        cat = (
            db.query(Category)
            .filter(
                Category.id == updates["category_id"],
                Category.restaurant_id == rest_id,
            )
            .first()
        )
        if not cat:
            raise HTTPException(status_code=404, detail="Category not found.")

    for k, v in updates.items():
        setattr(item, k, v)

    write_audit_log(
        db,
        action="menu_item.updated",
        entity_type="menu_item",
        entity_id=item.id,
        user=current_user,
        details={k: str(v) for k, v in updates.items()},
    )
    db.commit()
    loaded = (
        db.query(MenuItem)
        .options(joinedload(MenuItem.category))
        .filter(MenuItem.id == item.id)
        .first()
    )
    return _serialize_item(loaded)


@router.patch("/items/{item_id}/availability", response_model=MenuItemOut)
def toggle_item_availability(
    item_id: int,
    current_user: User = Depends(require_roles("admin", "kitchen", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    item = (
        db.query(MenuItem)
        .options(joinedload(MenuItem.category))
        .filter(MenuItem.id == item_id, MenuItem.restaurant_id == rest_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found.")
    item.is_available = not item.is_available
    write_audit_log(
        db,
        action="menu_item.availability_toggled",
        entity_type="menu_item",
        entity_id=item.id,
        user=current_user,
        details={"is_available": item.is_available},
    )
    db.commit()
    db.refresh(item)
    return _serialize_item(item)


@router.delete("/items/{item_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_menu_item(
    item_id: int,
    current_user: User = Depends(require_roles("admin", "super_admin")),
    db: Session = Depends(get_db),
):
    rest_id = resolve_restaurant_scope(current_user)
    item = (
        db.query(MenuItem)
        .filter(MenuItem.id == item_id, MenuItem.restaurant_id == rest_id)
        .first()
    )
    if not item:
        raise HTTPException(status_code=404, detail="Menu item not found.")
    write_audit_log(
        db,
        action="menu_item.deleted",
        entity_type="menu_item",
        entity_id=item.id,
        user=current_user,
        details={"name": item.name},
    )
    db.delete(item)
    db.commit()


@router.post("/upload-image")
async def upload_food_image(
    file: UploadFile = File(...),
    _current_user: User = Depends(require_roles("admin", "super_admin")),
):
    """Upload and store a food item image locally under uploads/menu/."""
    ext = Path(file.filename or "dish.jpg").suffix.lower()
    if ext not in ALLOWED_IMAGE_EXTS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported image format. Use PNG, JPG, JPEG, WEBP or SVG.",
        )
    content = await file.read()
    if len(content) > 8 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Image must be under 8 MB.")

    MENU_UPLOADS_DIR.mkdir(parents=True, exist_ok=True)
    safe_stem = re.sub(r"[^a-z0-9-]+", "-", Path(file.filename or "dish").stem.lower()).strip("-")[:32] or "dish"
    filename = f"{safe_stem}-{secrets.token_hex(4)}{ext}"
    (MENU_UPLOADS_DIR / filename).write_bytes(content)
    return {"image_url": f"/uploads/menu/{filename}", "filename": filename}
