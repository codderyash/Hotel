"""Idempotent initial database seeder (roles, default accounts, restaurant, menu & 10 tables)."""

from datetime import datetime, timedelta
from decimal import Decimal
import logging

from sqlalchemy.orm import Session

from app.config import get_settings
from app.models import (
    Category,
    MenuItem,
    Order,
    OrderItem,
    OrderStatusHistory,
    Restaurant,
    RestaurantTable,
    Role,
    Subscription,
    User,
)
from app.security.auth import hash_password
from app.services.qr_service import generate_qr_token, generate_table_qr_image

logger = logging.getLogger(__name__)


DEMO_CATEGORIES = [
    ("Breakfast", "breakfast", "Fresh morning breakfast & hot beverages", "coffee", 1),
    ("Main Course", "main-course", "Homestyle Konkani & Maharashtrian dishes", "utensils", 2),
    ("Thali", "thali", "Complete traditional thali meals", "soup", 3),
    ("Fish Fry", "fish-fry", "Fresh coastal fish fry (APS - Ask for Price)", "fish", 4),
]

DEMO_MENU_ITEMS = [
    # Breakfast (8)
    ("breakfast", "Tea", None, "20.00", "0.00", None, None, True, True, False, "none", 6, 1),
    ("breakfast", "Coffee", None, "30.00", "0.00", None, None, True, True, False, "none", 6, 2),
    ("breakfast", "Pineapple Sheera", None, "50.00", "0.00", None, None, True, True, False, "none", 10, 3),
    ("breakfast", "Kanda Poha", None, "50.00", "0.00", None, None, True, True, False, "none", 10, 4),
    ("breakfast", "Upma", None, "50.00", "0.00", None, None, True, True, False, "none", 10, 5),
    ("breakfast", "Misal Pav", None, "80.00", "0.00", None, None, True, True, False, "none", 12, 6),
    ("breakfast", "Omelette Pav (Single)", None, "50.00", "0.00", None, None, False, True, False, "none", 10, 7),
    ("breakfast", "Bhurji Pav (Single)", None, "60.00", "0.00", None, None, False, True, False, "none", 10, 8),
    # Main Course (9)
    ("main-course", "Bhakri", None, "25.00", "0.00", None, None, True, True, False, "none", 8, 1),
    ("main-course", "Chapati", None, "15.00", "0.00", None, None, True, True, False, "none", 6, 2),
    ("main-course", "Rice (1 Bowl)", None, "30.00", "0.00", None, None, True, True, False, "none", 6, 3),
    ("main-course", "Solkadhi", None, "70.00", "0.00", None, None, True, True, False, "none", 5, 4),
    ("main-course", "Modak", None, "30.00", "0.00", "Orders Accepted", None, True, True, False, "none", 10, 5),
    ("main-course", "Puran Poli", None, "30.00", "0.00", "Orders Accepted", None, True, True, False, "none", 10, 6),
    ("main-course", "Sukat Bhakri", None, "150.00", "0.00", None, None, False, True, False, "none", 15, 7),
    ("main-course", "Chicken Bhakri", None, "200.00", "0.00", None, None, False, True, False, "none", 18, 8),
    ("main-course", "Prawn Masala", None, "250.00", "0.00", None, None, False, True, False, "none", 18, 9),
    # Thali (7)
    ("thali", "Veg Thali", "Dal, Rice, Chapati, Pickle.", "200.00", "0.00", "Thali", None, True, True, False, "none", 15, 1),
    ("thali", "Chicken Thali", "Rice, Chapati, Chicken.", "300.00", "0.00", "Thali", None, False, True, False, "none", 18, 2),
    ("thali", "Egg Thali", "Rice, Chapati, Egg Curry.", "150.00", "0.00", "Thali", None, False, True, False, "none", 15, 3),
    ("thali", "Prawn Thali", "Chapati, Rice, Prawns, Curry Gravy.", "350.00", "0.00", "Thali", None, False, True, False, "none", 20, 4),
    ("thali", "Pomfret Thali", "Rice, Chapati, Pomfret Fry, Prawn Curry.", "0.00", "0.00", "APS", None, False, True, False, "none", 20, 5),
    ("thali", "Surmai Thali", "Rice, Chapati, Surmai Fry, Prawn Curry.", "0.00", "0.00", "APS", None, False, True, False, "none", 20, 6),
    ("thali", "Bangda Thali", "Rice, Chapati, Bangda Fry, Prawn Curry.", "0.00", "0.00", "APS", None, False, True, False, "none", 20, 7),
    # Fish Fry (3)
    ("fish-fry", "Pomfret Fry", None, "0.00", "0.00", "APS", None, False, True, False, "none", 15, 1),
    ("fish-fry", "Surmai Fry", None, "0.00", "0.00", "APS", None, False, True, False, "none", 15, 2),
    ("fish-fry", "Bangda Fry", None, "0.00", "0.00", "APS", None, False, True, False, "none", 15, 3),
]

TABLE_LAYOUT = [
    (1, "Main Hall", 4),
    (2, "Main Hall", 4),
    (3, "Main Hall", 4),
    (4, "Main Hall", 4),
]


def seed_initial_data(db: Session) -> None:
    """Safely seed roles, demo restaurant, staff users, menu and 10 table QR codes."""
    settings = get_settings()

    # 1. Roles
    role_defs = [
        ("super_admin", "Super Admin", "Multi-restaurant platform administrator"),
        ("admin", "Restaurant Admin", "Full access to restaurant management"),
        ("kitchen", "Kitchen Staff", "Live kitchen display & order workflow"),
        ("staff", "Waitstaff / Cashier", "Service requests and billing desk"),
    ]
    role_map = {}
    for name, display, desc in role_defs:
        role = db.query(Role).filter(Role.name == name).first()
        if not role:
            role = Role(name=name, display_name=display, description=desc)
            db.add(role)
            db.flush()
        role_map[name] = role

    # 2. Restaurant
    restaurant = (
        db.query(Restaurant).filter(Restaurant.slug == "green-leaf-kitchen").first()
    )
    if not restaurant:
        restaurant = Restaurant(
            name="Shree Prasad Khanaval",
            slug="green-leaf-kitchen",
            tagline="श्री प्रसाद खानावळ",
            address="Shree Prasad Khanaval",
            currency_symbol="₹",
            currency_code="INR",
            tax_name="GST",
            tax_rate=Decimal("5.00"),
            service_charge_rate=Decimal("0.00"),
            invoice_footer="Thank you for dining with us! • Powered by ScanServe",
            delayed_order_minutes=15,
            allow_legacy_table_url=settings.ALLOW_LEGACY_TABLE_URL,
        )
        db.add(restaurant)
        db.flush()

        db.add(
            Subscription(
                restaurant_id=restaurant.id,
                plan_name="offline_pro",
                status="active",
                monthly_price=Decimal("999.00"),
                max_tables=30,
                max_menu_items=500,
                features_json={
                    "qr_ordering": True,
                    "kitchen_display": True,
                    "analytics": True,
                    "billing": True,
                    "offline_mode": True,
                },
            )
        )

    # 3. Default Users
    default_users = [
        (
            settings.DEFAULT_ADMIN_EMAIL,
            settings.DEFAULT_ADMIN_PASSWORD,
            "Restaurant Manager",
            role_map["admin"],
            restaurant.id,
        ),
        (
            settings.DEFAULT_KITCHEN_EMAIL,
            settings.DEFAULT_KITCHEN_PASSWORD,
            "Head Chef",
            role_map["kitchen"],
            restaurant.id,
        ),
        (
            settings.DEFAULT_SUPER_ADMIN_EMAIL,
            settings.DEFAULT_SUPER_ADMIN_PASSWORD,
            "ScanServe Platform Admin",
            role_map["super_admin"],
            None,
        ),
    ]
    for email, password, full_name, role, rest_id in default_users:
        if not db.query(User).filter(User.email == email).first():
            db.add(
                User(
                    restaurant_id=rest_id,
                    role_id=role.id,
                    full_name=full_name,
                    email=email,
                    password_hash=hash_password(password),
                    is_active=True,
                )
            )

    # 4. Tables + QR PNG generation
    existing_tables = (
        db.query(RestaurantTable)
        .filter(RestaurantTable.restaurant_id == restaurant.id)
        .count()
    )
    if existing_tables == 0:
        for tbl_num, section, cap in TABLE_LAYOUT:
            table = RestaurantTable(
                restaurant_id=restaurant.id,
                table_number=tbl_num,
                display_name=f"Table {tbl_num}",
                section=section,
                capacity=cap,
                qr_token=generate_qr_token(tbl_num),
                status="available",
            )
            db.add(table)
            db.flush()
            try:
                rel_path, _ = generate_table_qr_image(
                    table, restaurant_name=restaurant.name
                )
                table.qr_image_path = rel_path
            except Exception as exc:
                logger.warning("QR generation skipped for table %s: %s", tbl_num, exc)

    # 5. Categories
    cat_map = {}
    for name, slug, desc, icon, order_idx in DEMO_CATEGORIES:
        cat = (
            db.query(Category)
            .filter(Category.restaurant_id == restaurant.id, Category.slug == slug)
            .first()
        )
        if not cat:
            cat = Category(
                restaurant_id=restaurant.id,
                name=name,
                slug=slug,
                description=desc,
                icon=icon,
                display_order=order_idx,
            )
            db.add(cat)
            db.flush()
        cat_map[slug] = cat

    # 6. Menu items
    existing_items = (
        db.query(MenuItem).filter(MenuItem.restaurant_id == restaurant.id).count()
    )
    if existing_items == 0:
        for (
            cat_slug,
            name,
            desc,
            price,
            disc,
            offer,
            img,
            is_veg,
            is_avail,
            is_feat,
            spice,
            prep,
            disp,
        ) in DEMO_MENU_ITEMS:
            db.add(
                MenuItem(
                    restaurant_id=restaurant.id,
                    category_id=cat_map[cat_slug].id,
                    name=name,
                    description=desc,
                    price=Decimal(price),
                    discount_percent=Decimal(disc),
                    special_offer_label=offer,
                    image_url=img,
                    is_veg=is_veg,
                    is_available=is_avail,
                    is_featured=is_feat,
                    spice_level=spice,
                    prep_time_minutes=prep,
                    display_order=disp,
                )
            )
        db.flush()

    # Note: Never auto-seed dummy/test orders on startup so commercial deployments stay clean.
    db.commit()
    logger.info("ScanServe seed check completed.")
